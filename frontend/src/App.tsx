import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { fetchBills } from "./api/bills";
import { setSignedOutHandler } from "./api/client";
import { fetchPayees } from "./api/payees";
import { fetchPaymentMethods } from "./api/paymentMethods";
import Footer from "./components/Footer";
import SlowRequestBanner from "./components/SlowRequestBanner";
import { BILLS_KEY } from "./hooks/useBills";
import { useIdleLogout } from "./hooks/useIdleLogout";
import { PAYEES_KEY } from "./hooks/usePayees";
import { PAYMENT_METHODS_KEY } from "./hooks/usePaymentMethods";
import { followOtherTabs, markSignedOut, useSession } from "./hooks/useSession";
import { idleTimeLeft } from "./lib/idle";
import BillsPage from "./routes/BillsPage";
import ImportPage from "./routes/ImportPage";
import LoginPage from "./routes/LoginPage";
import ManagePayeesPage from "./routes/ManagePayeesPage";
import ManagePaymentMethodsPage from "./routes/ManagePaymentMethodsPage";
import NotificationsPage from "./routes/NotificationsPage";
import RecurringBillsPage from "./routes/RecurringBillsPage";
import ReportsPage from "./routes/ReportsPage";

function ProtectedRoute({ children, preloadBills = false }: { children: React.ReactNode; preloadBills?: boolean }) {
  const { authenticated, isLoading } = useSession();
  const queryClient = useQueryClient();

  // Ask for the page's data alongside the session check instead of after it. The API checks the
  // session itself, so someone who's signed out just gets a 401.
  useEffect(() => {
    if (!preloadBills || idleTimeLeft() <= 0) return;
    void queryClient.prefetchQuery({ queryKey: BILLS_KEY, queryFn: fetchBills });
    void queryClient.prefetchQuery({ queryKey: PAYEES_KEY, queryFn: fetchPayees });
    void queryClient.prefetchQuery({ queryKey: PAYMENT_METHODS_KEY, queryFn: fetchPaymentMethods });
  }, [preloadBills, queryClient]);
  useIdleLogout(authenticated);

  if (isLoading) return <div className="page-loading">Loading…</div>;
  if (!authenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  const queryClient = useQueryClient();
  useEffect(() => setSignedOutHandler(() => markSignedOut(queryClient)), [queryClient]);
  useEffect(() => followOtherTabs(queryClient), [queryClient]);

  return (
    <>
      <SlowRequestBanner />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute preloadBills>
              <BillsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reports"
          element={
            <ProtectedRoute>
              <ReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/import"
          element={
            <ProtectedRoute>
              <ImportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/recurring"
          element={
            <ProtectedRoute>
              <RecurringBillsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/payees"
          element={
            <ProtectedRoute>
              <ManagePayeesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/payment-methods"
          element={
            <ProtectedRoute>
              <ManagePaymentMethodsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Footer />
    </>
  );
}
