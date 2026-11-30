import { Navigate, Route, Routes } from "react-router-dom";
import { PublicLayout } from "../components/layouts/PublicLayout";
import { HomePage } from "../features/home/HomePage";

export function AppRouter() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
