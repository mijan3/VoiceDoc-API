import Link from "next/link";
export default function AuthError() {
  return <main className="p-8"><h1 className="text-2xl font-bold">Sign-in was not completed</h1>
    <p>You may have cancelled, or the callback expired.</p>
    <Link className="underline" href="/login">Try signing in again</Link></main>;
}
