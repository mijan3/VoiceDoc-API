import Link from "next/link";
import { Icon } from "../../visuals";

export default function AuthError() {
  return (
    <main className="vd-auth">
      <div className="vd-auth-card">
        <Icon name="alert" />
        <h1>Sign-in was not completed</h1>
        <p>You may have cancelled, or the callback expired.</p>
        <Link className="vd-action vd-primary" href="/login">
          Try signing in again <Icon name="arrow" />
        </Link>
      </div>
    </main>
  );
}
