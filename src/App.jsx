import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";

import UploadScreen from "./screens/UploadScreen";
import TintSelectionScreen from "./screens/TintSelectionScreen";
import CeramicSelectionScreen from "./screens/CeramicSelectionScreen";
import RenderPreviewScreen from "./screens/RenderPreviewScreen";

import { AppStateProvider } from "./state/AppStateProvider";

function App() {
  return (
    <AppStateProvider>
      <Router>
        {/* Layout wrapper for all steps */}
        <div className="min-h-screen bg-white">
          <div className="max-w-4xl mx-auto px-4 py-10">
            <Routes>
              <Route path="/" element={<UploadScreen />} />
              <Route path="/tint" element={<TintSelectionScreen />} />
              <Route path="/ceramic" element={<CeramicSelectionScreen />} />
              <Route path="/preview" element={<RenderPreviewScreen />} />
              {/* Fallback: send any unknown route back to start */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </div>
      </Router>
    </AppStateProvider>
  );
}

export default App;

