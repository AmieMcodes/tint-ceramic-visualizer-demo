// src/screens/PreviewScreen.jsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../state/AppStateProvider.jsx';

const TINT_LABELS = {
  no_tint: 'No Tint',
  '5': '5%',
  '15': '15%',
  '20': '20%',
  '35': '35%',
  '50': '50%',
};

const CERAMIC_LABELS = {
  none: 'No Ceramic',
  opx: 'OPX – 1-Year',
  op3: 'OP3 – 3-Year',
  op5: 'OP5 – 5-Year',
  op7: 'OP7 – 7-Year',
  op9: 'OP9 – 9-Year',
};

const CERAMIC_FILTERS = {
  none: { brightness: 1.0, contrast: 1.0, saturation: 1.0 },
  opx: { brightness: 1.02, contrast: 1.02, saturation: 1.03 },
  op3: { brightness: 1.03, contrast: 1.04, saturation: 1.05 },
  op5: { brightness: 1.04, contrast: 1.06, saturation: 1.06 },
  op7: { brightness: 1.05, contrast: 1.08, saturation: 1.07 },
  op9: { brightness: 1.06, contrast: 1.10, saturation: 1.08 },
};

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function ensureDataUrl(maybeBase64OrDataUrl, mime = 'image/png') {
  if (!maybeBase64OrDataUrl) return null;
  if (typeof maybeBase64OrDataUrl !== 'string') return null;
  if (maybeBase64OrDataUrl.startsWith('data:image/')) return maybeBase64OrDataUrl;
  return `data:${mime};base64,${maybeBase64OrDataUrl}`;
}

async function applyCeramicGloss(previewBase64OrDataUrl, ceramicPackage) {
  const key = ceramicPackage || 'none';
  const preset = CERAMIC_FILTERS[key] || CERAMIC_FILTERS.none;

  if (
    !ceramicPackage ||
    ceramicPackage === 'none' ||
    (preset.brightness === 1 && preset.contrast === 1 && preset.saturation === 1)
  ) {
    return previewBase64OrDataUrl;
  }

  const previewDataUrl = ensureDataUrl(previewBase64OrDataUrl, 'image/png');
  if (!previewDataUrl) return previewBase64OrDataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');

        ctx.filter = `brightness(${preset.brightness}) contrast(${preset.contrast}) saturate(${preset.saturation})`;
        ctx.drawImage(img, 0, 0);

        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(previewDataUrl);
      }
    };
    img.onerror = () => resolve(previewDataUrl);
    img.src = previewDataUrl;
  });
}

export default function PreviewScreen() {
  const { uploadedFiles, selectedTint, selectedCeramic } = useAppState();
  const navigate = useNavigate();

  // ✅ integration-ready API endpoint (env override supported)
  const API_URL =
    import.meta.env.VITE_PREVIEW_API_URL || 'http://localhost:3001/api/preview';

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [previewImageBase64, setPreviewImageBase64] = useState(null);
  const [useAiMask, setUseAiMask] = useState(false);

  const tintLabel = TINT_LABELS[selectedTint] || 'Not selected';
  const ceramicLabel = CERAMIC_LABELS[selectedCeramic] || 'Not selected';

  let tintPercentage = 35;
  if (selectedTint && selectedTint !== 'no_tint') {
    const parsed = parseInt(selectedTint, 10);
    if (!Number.isNaN(parsed)) tintPercentage = parsed === 15 ? 20 : parsed;
  }

const handleGeneratePreview = async () => {
  setError(null);
  setPreviewImageBase64(null);

  if (!uploadedFiles?.length) {
    setError("Missing uploaded photo.");
    return;
  }

  try {
    setIsGenerating(true);

    // IMPORTANT: Ensure this is the exact URL being used
    const API_URL =
      import.meta.env.VITE_PREVIEW_API_URL || "http://localhost:3001/api/preview";

    console.log("[preview] API_URL =", API_URL);

    const file = uploadedFiles[0];
    const fullDataUrl = await fileToDataUrl(file);
    const imageBase64 = fullDataUrl.split(",")[1];

    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64,
        tintConfig: { front: tintPercentage }, // keep your existing shape
        ceramicPackage: selectedCeramic || null,
        useAiMask: false,
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Preview service error ${response.status}: ${text}`);
    }

    const data = await response.json();

    if (!data?.previewImageBase64) {
      throw new Error("Missing previewImageBase64 in response.");
    }

    setPreviewImageBase64(data.previewImageBase64);
  } catch (err) {
    console.error("[preview] Failed:", err);
    setError("Failed to reach preview service.");
  } finally {
    setIsGenerating(false);
  }
};

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold">Review Your Tint & Ceramic Package</h2>

      <div className="space-y-3">
        <div className="rounded-xl border p-4 bg-white">
          <div className="text-sm text-gray-600">Tint</div>
          <div className="font-medium">{tintLabel}</div>
        </div>

        <div className="rounded-xl border p-4 bg-white">
          <div className="text-sm text-gray-600">Ceramic</div>
          <div className="font-medium">{ceramicLabel}</div>
        </div>

      </div>

      <div className="flex gap-3">
        <button
          onClick={() => navigate(-1)}
          className="border rounded px-4 py-2"
        >
          Back
        </button>

        <button
          onClick={handleGeneratePreview}
          disabled={isGenerating}
          className="bg-blue-700 text-white rounded px-4 py-2 disabled:opacity-50"
        >
          {isGenerating ? 'Generating…' : 'Generate preview'}
        </button>
      </div>

      {error && <div className="text-red-600 text-sm">{error}</div>}

      {previewImageBase64 && (
        <div className="border rounded-xl p-4 bg-white">
          <img
            src={previewImageBase64}
            alt="Preview"
            className="max-h-[480px] mx-auto rounded shadow"
          />
        </div>
      )}
    </div>
  );
}

