import { useNavigate } from 'react-router-dom'
import { useAppState } from '../state/AppStateProvider.jsx'

const CERAMIC_OPTIONS = [
  { id: 'none', label: 'No Ceramic', description: 'No ceramic coating selected.' },
  { id: 'opx', label: 'OPX – 1-Year', description: 'Entry-level 1-year ceramic protection.' },
  { id: 'op3', label: 'OP3 – 3-Year', description: 'Durable 3-year ceramic coating.' },
  { id: 'op5', label: 'OP5 – 5-Year', description: 'Premium 5-year ceramic protection.' },
  { id: 'op7', label: 'OP7 – 7-Year', description: 'High-end 7-year ceramic performance.' },
  { id: 'op9', label: 'OP9 – 9-Year', description: 'Top-tier 9-year ceramic coating.' },
];

export default function CeramicSelectionScreen() {
  const { selectedCeramic, setSelectedCeramic } = useAppState()
  const navigate = useNavigate()

  function handleContinue() {
    if (!selectedCeramic) return
    navigate('/render-preview')
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold">Choose Ceramic Coating</h2>
        <p className="mt-2 text-gray-600">
          Select your ceramic package. This will be reflected in the final preview.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {CERAMIC_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setSelectedCeramic(option.id)}
            className={[
              'text-left rounded-xl border p-4 bg-white hover:bg-gray-50 transition',
              selectedCeramic === option.id
                ? 'border-gray-900 ring-2 ring-gray-900/10'
                : 'border-gray-200',
            ].join(' ')}
          >
            <div className="font-semibold">{option.label}</div>
            <p className="mt-1 text-sm text-gray-600">{option.description}</p>
          </button>
        ))}
      </div>

      <div className="pt-4 border-t border-gray-200">
        <button
          type="button"
          onClick={handleContinue}
          className="inline-flex items-center px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-40"
          disabled={!selectedCeramic}
        >
          Continue to preview
        </button>
      </div>
    </div>
  )
}

