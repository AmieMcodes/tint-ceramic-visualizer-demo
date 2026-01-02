// src/routes/AppRouter.jsx
import { Routes, Route } from "react-router-dom";
import MainLayout from "../layout/MainLayout.jsx";
import UploadScreen from "../screens/UploadScreen.jsx";
import TintSelectionScreen from "../screens/TintSelectionScreen.jsx";
import CeramicSelectionScreen from "../screens/CeramicSelectionScreen.jsx";
import PreviewScreen from "../screens/PreviewScreen.jsx";
import AdminDashboardScreen from "../screens/AdminDashboardScreen.jsx";

export default function AppRouter() {
  return (
    <MainLayout>
      <Routes>
        {/* Upload / start */}
        <Route path="/" element={<UploadScreen />} />

        {/* Tint selection */}
        <Route path="/tint" element={<TintSelectionScreen />} />

        {/* Ceramic selection */}
        <Route path="/ceramic" element={<CeramicSelectionScreen />} />

        {/* Original preview route */}
        <Route path="/preview" element={<PreviewScreen />} />

        {/* Alias for older/new code paths that navigate to /render-preview */}
        <Route path="/render-preview" element={<PreviewScreen />} />

        {/* Admin dashboard */}
        <Route path="/admin" element={<AdminDashboardScreen />} />
      </Routes>
    </MainLayout>
  );
}

