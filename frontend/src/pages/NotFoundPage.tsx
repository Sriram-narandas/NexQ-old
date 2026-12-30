import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { Button, Card, EmptyState } from "../components/ui";

export function NotFoundPage() {
  return (
    <CustomerLayout>
      <div style={{ maxWidth: 500, margin: "28px auto" }}>
        <Card elevated padding="lg">
          <EmptyState
            icon={<Compass size={28} />}
            title="Page not found"
            description="The page you're looking for doesn't exist or may have moved."
            action={
              <Link to="/">
                <Button variant="primary">Back to Discover Map</Button>
              </Link>
            }
          />
        </Card>
      </div>
    </CustomerLayout>
  );
}
