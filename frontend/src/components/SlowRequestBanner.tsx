import { useSlowRequest } from "../hooks/useSlowRequest";

export default function SlowRequestBanner() {
  const slow = useSlowRequest();
  if (!slow) return null;

  return (
    <div className="slow-request-banner" role="status">
      Still working. If nobody has used the app for a while, the database can take up to a minute to
      wake up.
    </div>
  );
}
