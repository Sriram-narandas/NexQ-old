import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { useQueueStream, type ConnectionStatus } from "../hooks/useQueueStream";
import type {
  AppointmentInfo,
  AuthResponse,
  QRPass,
  QueueEventEnvelope,
  TicketInfo,
  UiLanguage,
  UserProfile,
} from "../types";
import { playTurnChime } from "../utils/audioChime";

interface AuthContextValue {
  token: string | null;
  user: UserProfile | null;
  authLoading: boolean;
  tickets: TicketInfo[];
  appointments: AppointmentInfo[];
  activeTicket: TicketInfo | null;
  feedbackTicket: TicketInfo | null;
  wsConnected: boolean;
  wsStatus: ConnectionStatus;
  chimesEnabled: boolean;
  toast: string | null;
  setChimesEnabled: (enabled: boolean) => void;
  setToast: (msg: string | null) => void;
  setFeedbackTicket: (tk: TicketInfo | null) => void;
  refreshCustomerState: (overrideToken?: string, overrideRole?: string) => Promise<void>;
  handleAuthSuccess: (auth: AuthResponse) => Promise<UserProfile>;
  logout: () => void;
  switchLanguage: (lang: UiLanguage) => Promise<void>;
  registerJoinedTicket: (ticket: TicketInfo, qrPass: QRPass) => void;
  registerBookedAppointment: (appt: AppointmentInfo, qrPass: QRPass) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const CHIME_STORAGE_KEY = "nexq_chimes_enabled";

export function AuthProvider({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("nexq_token"));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem("nexq_token"))
  );
  const [tickets, setTickets] = useState<TicketInfo[]>([]);
  const [appointments, setAppointments] = useState<AppointmentInfo[]>([]);
  const [feedbackTicket, setFeedbackTicket] = useState<TicketInfo | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [chimesEnabled, setChimesEnabledState] = useState<boolean>(() => {
    const saved = localStorage.getItem(CHIME_STORAGE_KEY);
    return saved === null ? true : saved === "true";
  });
  const skipNextTokenFetchRef = useRef(false);

  const setChimesEnabled = useCallback((enabled: boolean) => {
    setChimesEnabledState(enabled);
    localStorage.setItem(CHIME_STORAGE_KEY, String(enabled));
  }, []);

  const activeTicket =
    tickets.find((tk) => tk.status === "CALLED" || tk.status === "WAITING") ?? null;

  const refreshCustomerState = useCallback(
    async (overrideToken?: string, overrideRole?: string, includeMe = true) => {
      const authToken = overrideToken ?? token;
      const role = overrideRole ?? user?.role;
      if (!authToken || role !== "CUSTOMER") return;
      if (includeMe) {
        const [tkRes, apRes, meRes] = await Promise.all([
          api.myTickets(authToken),
          api.myAppointments(authToken),
          api.me(authToken),
        ]);
        setTickets(tkRes.tickets);
        setAppointments(apRes.appointments);
        setUser(meRes.user);
      } else {
        const [tkRes, apRes] = await Promise.all([
          api.myTickets(authToken),
          api.myAppointments(authToken),
        ]);
        setTickets(tkRes.tickets);
        setAppointments(apRes.appointments);
      }
    },
    [token, user?.role]
  );

  useEffect(() => {
    if (!token) {
      setUser(null);
      setTickets([]);
      setAppointments([]);
      setAuthLoading(false);
      return;
    }

    if (skipNextTokenFetchRef.current) {
      skipNextTokenFetchRef.current = false;
      setAuthLoading(false);
      return;
    }

    let cancelled = false;
    setAuthLoading(true);
    void api
      .me(token)
      .then(async (res) => {
        if (cancelled) return;
        setUser(res.user);
        void i18n.changeLanguage(res.user.language);
        if (res.user.role === "CUSTOMER") {
          await refreshCustomerState(token, res.user.role, false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem("nexq_token");
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleQueueEvent = useCallback(
    (evt: QueueEventEnvelope) => {
      if (!token || !user) return;
      if (evt.event === "ticket_called" && evt.data.customer_id === user.customer_id) {
        if (chimesEnabled) playTurnChime("called");
        setToast(
          `Ticket ${String(evt.data.ticket_id)} called at ${String(evt.data.counter_label)}!`
        );
      } else if (
        evt.event === "turn_approaching" &&
        evt.data.customer_id === user.customer_id
      ) {
        if (chimesEnabled) playTurnChime("approaching");
        setToast(
          `Turn approaching: ${String(evt.data.ticket_id)} is #${String(evt.data.position_in_line)} in line!`
        );
      } else if (
        evt.event === "ticket_completed" &&
        evt.data.customer_id === user.customer_id
      ) {
        void refreshCustomerState(token, user.role).then(() => {
          const completedId = String(evt.data.ticket_id);
          setTickets((prev) => {
            const match = prev.find((p) => p.ticket_id === completedId);
            if (match) setFeedbackTicket(match);
            return prev;
          });
        });
        return;
      } else if (evt.event === "points_awarded" && evt.data.customer_id === user.customer_id) {
        if (chimesEnabled) playTurnChime("points");
      }

      if (user.role === "CUSTOMER") {
        void refreshCustomerState(token, user.role);
      }
    },
    [token, user, chimesEnabled, refreshCustomerState]
  );

  const { connected: wsConnected, status: wsStatus } = useQueueStream(
    activeTicket?.queue_id ?? null,
    handleQueueEvent,
    {
      onRefresh: () => {
        if (token && user?.role === "CUSTOMER") {
          void refreshCustomerState(token, user.role);
        }
      },
    }
  );

  const switchLanguage = useCallback(
    async (lang: UiLanguage) => {
      await i18n.changeLanguage(lang);
      if (token) {
        void api
          .updateLanguage(token, lang)
          .then((res) => setUser(res.user))
          .catch(() => {});
      }
    },
    [i18n, token]
  );

  const handleAuthSuccess = useCallback(
    async (auth: AuthResponse): Promise<UserProfile> => {
      localStorage.setItem("nexq_token", auth.access_token);
      skipNextTokenFetchRef.current = true;
      setToken(auth.access_token);
      setUser(auth.user);
      setAuthLoading(false);
      void i18n.changeLanguage(auth.user.language);
      if (auth.user.role === "CUSTOMER") {
        await refreshCustomerState(auth.access_token, auth.user.role, false);
      }
      return auth.user;
    },
    [i18n, refreshCustomerState]
  );

  const logout = useCallback(() => {
    localStorage.removeItem("nexq_token");
    setToken(null);
    setUser(null);
    setTickets([]);
    setAppointments([]);
    setFeedbackTicket(null);
  }, []);

  const registerJoinedTicket = useCallback(
    (ticket: TicketInfo, qrPass: QRPass) => {
      setTickets((prev) => [
        { ...ticket, qr_pass: qrPass },
        ...prev.filter((item) => item.ticket_id !== ticket.ticket_id),
      ]);
      if (ticket.position_in_line <= 2 && chimesEnabled) {
        playTurnChime("approaching");
      }
      if (token && user && user.role === "CUSTOMER") {
        void api
          .myTickets(token)
          .then((res) => setTickets(res.tickets))
          .catch(() => {});
      }
    },
    [chimesEnabled, token, user, refreshCustomerState]
  );

  const registerBookedAppointment = useCallback(
    (appt: AppointmentInfo, qrPass: QRPass) => {
      setAppointments((prev) => [{ ...appt, qr_pass: qrPass }, ...prev]);
      if (token && user) {
        void refreshCustomerState(token, user.role);
      }
    },
    [token, user, refreshCustomerState]
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        authLoading,
        tickets,
        appointments,
        activeTicket,
        feedbackTicket,
        wsConnected,
        wsStatus,
        chimesEnabled,
        toast,
        setChimesEnabled,
        setToast,
        setFeedbackTicket,
        refreshCustomerState,
        handleAuthSuccess,
        logout,
        switchLanguage,
        registerJoinedTicket,
        registerBookedAppointment,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
