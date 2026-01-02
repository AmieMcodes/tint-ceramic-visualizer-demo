import { useNavigate } from 'react-router-dom'
import { useAppState } from '../state/AppStateProvider.jsx'

export default function UploadScreen() {
  const { uploadedFiles, setUploadedFiles } = useAppState()
  const navigate = useNavigate()

  // ---- File change handler ----
  function handleFileChange(event) {
    const selectedFiles = Array.from(event.target.files || [])

    // We intentionally support ONE photo in this version.
    // If a user selects multiple, we keep only the first.
    const primary = selectedFiles[0] ? [selectedFiles[0]] : []
    setUploadedFiles(primary)
  }

  function handleContinue() {
    if (uploadedFiles.length === 0) return
    navigate('/tint')
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-semibold">Upload a vehicle photo</h2>
        <p className="mt-2 text-gray-600">
          Upload <strong>one</strong> clear photo. Next you’ll choose a tint percentage
          and ceramic package, and we’ll generate a realistic preview.
        </p>
      </div>

      {/* Upload area */}
      <div className="border border-dashed border-gray-300 rounded-xl p-8 bg-white">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-gray-700 font-medium">
            Drag &amp; drop your vehicle photo here
          </p>
          <p className="text-sm text-gray-500">
            Or click the button below to choose an image from your device.
          </p>

          <label className="inline-flex items-center px-4 py-2 rounded-lg border border-gray-300 bg-gray-50 text-sm font-medium cursor-pointer hover:bg-gray-100">
            <span>Choose photo</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>

          <p className="text-xs text-gray-400">
            This version uses <strong>one primary photo</strong> for the most accurate
            and consistent preview.
          </p>
        </div>
      </div>

      {/* BEST RESULTS card */}
      <div className="mt-2 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <h3 className="font-semibold mb-1">📸 Best Results</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            Stand about <strong>8–12 feet</strong> away and keep the{' '}
            <strong>full vehicle</strong> in frame.
          </li>
          <li>
            Make sure <strong>only your car</strong> is in the photo.
          </li>
          <li>
            Use <strong>normal daylight</strong> when possible (avoid night shots or
            very dark garages).
          </li>
          <li>
            Keep the car <strong>centered</strong> so the whole side is visible.
          </li>
        </ul>
      </div>

      {/* Selected photo */}
      <div className="space-y-2">
        <h3 className="text-lg font-semibold">Selected photo</h3>
        {uploadedFiles.length === 0 ? (
          <p className="text-sm text-gray-500">No photo selected yet.</p>
        ) : (
          <ul className="space-y-1 text-sm text-gray-700">
            {uploadedFiles.map((file, index) => (
              <li
                key={index}
                className="flex justify-between border-b border-gray-100 pb-1"
              >
                <span className="truncate max-w-xs">{file.name}</span>
                <span className="text-gray-400">
                  {Math.round(file.size / 1024)} KB
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Continue */}
      <div className="pt-4 border-t border-gray-200">
        <button
          type="button"
          onClick={handleContinue}
          className="inline-flex items-center px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-40"
          disabled={uploadedFiles.length === 0}
        >
          Continue to tint selection
        </button>
      </div>
    </div>
  )
}

