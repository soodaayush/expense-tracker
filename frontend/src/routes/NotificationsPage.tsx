import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useNotificationPreferencesQuery, useUpdateNotificationPreferences } from "../hooks/useNotificationPreferences";

const TIME_ZONES =
  typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC"];

// Everyone gets their email at 9am in their own time zone, so these are constants rather than form
// state.
// Must match the ALLOWED_SEND_HOURS check in api/src/lib/notificationValidation.ts.
const FIXED_SEND_HOUR = 9;
const FIXED_SEND_MINUTE = 0;

export default function NotificationsPage() {
  const preferencesQuery = useNotificationPreferencesQuery();
  const updatePreferences = useUpdateNotificationPreferences();

  const [loaded, setLoaded] = useState(false);
  const [email, setEmail] = useState("");
  const [enabled, setEnabled] = useState(false);
  // Text, so the box can be emptied while typing a new number.
  const [leadDaysText, setLeadDaysText] = useState("3");
  const leadDays = Number(leadDaysText);
  const leadDaysValid = leadDaysText.trim() !== "" && Number.isInteger(leadDays) && leadDays >= 0 && leadDays <= 90;
  const [timeZone, setTimeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  // Preferences arrive async from the query — populate the editable draft once, the first time
  // they show up, rather than on every refetch (which would stomp on in-progress edits).
  useEffect(() => {
    if (!preferencesQuery.data || loaded) return;
    const p = preferencesQuery.data;
    setEmail(p.email ?? "");
    setEnabled(p.enabled);
    setLeadDaysText(String(p.leadDays));
    // Nothing saved yet, so keep the browser's own time zone over the server's default.
    if (p.email !== null || p.enabled) setTimeZone(p.timeZone);
    setLoaded(true);
  }, [preferencesQuery.data, loaded]);

  function handleSave() {
    setMessage(null);
    const trimmedEmail = email.trim();

    if (enabled && !trimmedEmail) {
      setMessage({ text: "An email address is required to enable notifications.", error: true });
      return;
    }

    if (!leadDaysValid) {
      setMessage({ text: "Days before the due date must be a whole number from 0 to 90.", error: true });
      return;
    }

    updatePreferences.mutate(
      {
        email: trimmedEmail === "" ? null : trimmedEmail,
        enabled,
        leadDays,
        sendHour: FIXED_SEND_HOUR,
        sendMinute: FIXED_SEND_MINUTE,
        timeZone,
      },
      {
        onSuccess: () => setMessage({ text: "Saved.", error: false }),
        onError: (err) =>
          setMessage({ text: err instanceof Error ? err.message : "Failed to save", error: true }),
      }
    );
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>Notification Preferences</h1>
        <Link to="/" className="btn-link">
          Back to bills
        </Link>
      </header>

      {preferencesQuery.isLoading && <p>Loading…</p>}
      {preferencesQuery.isError && <p className="auth-error">Failed to load preferences. {preferencesQuery.error.message}</p>}
      {message && (message.error ? <p className="auth-error">{message.text}</p> : <p className="page-message">{message.text}</p>)}

      {loaded && (
        <div className="settings-card">
          <label className="settings-checkbox-field">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Email me reminders about upcoming bills
          </label>

          <div className="settings-field">
            <label htmlFor="notif-email">Email address</label>
            <input
              id="notif-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div className="settings-field">
            <label htmlFor="notif-lead-days">Remind me this many days before</label>
            <div className="settings-inline-field">
              <input
                id="notif-lead-days"
                type="number"
                min={0}
                max={90}
                value={leadDaysText}
                onChange={(e) => setLeadDaysText(e.target.value)}
              />
              <span>days</span>
            </div>
          </div>

          <div className="settings-field">
            <label htmlFor="notif-timezone">Time zone</label>
            <select id="notif-timezone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
              {(TIME_ZONES.includes(timeZone) ? TIME_ZONES : [timeZone, ...TIME_ZONES]).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <p className="settings-hint">
            You'll be reminded about each bill once
            {leadDaysValid &&
              (leadDays === 0 ? ", on its due date" : `, ${leadDays} day${leadDays === 1 ? "" : "s"} before it's due`)}
            . Reminders for the same day come in one email, around 9:00 AM in your time zone.
            {leadDaysValid &&
              leadDays > 7 &&
              " Recurring bills are only added a week ahead, so you'll hear about those about 7 days before."}
          </p>

          <button className="btn btn-primary" onClick={handleSave} disabled={updatePreferences.isPending}>
            {updatePreferences.isPending ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </div>
  );
}
