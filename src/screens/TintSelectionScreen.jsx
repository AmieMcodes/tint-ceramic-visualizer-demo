import { useNavigate } from 'react-router-dom'
import { useAppState } from '../state/AppStateProvider.jsx'

const TINT_OPTIONS = [
  { id: 'no_tint', label: 'No Tint', description: 'Factory-clear glass. No additional tint applied.' },
  { id: '5', label: '5%', description: 'Extreme privacy and shade. Very dark appearance.' },
  { id: '15', label: '15%', description: 'Deep tint for strong privacy and heat rejection.' },
  { id: '20', label: '20%', description: 'Popular choice for a darker, stylish look.' },
  { id: '35', label: '35%', description: 'Clean, classy look with noticeable shading.' },
  { id: '50', label: '50%', description: 'Light shading that takes the edge off glare.' },
];

export default function TintSelectionScreen() {
  const { selectedTint, setSelectedTint } = useAppState()
  const navigate = useNavigate()

  function handleContinue() {
    if (!selectedTint) return
    navigate('/ceramic')
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold">Choose Your Tint Level</h2>
        <p className="mt-2 text-gray-600">
          Pick the tint level you want to see on your car. We&apos;ll apply this setting to your preview render.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {TINT_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setSelectedTint(option.id)}
            className={[
              'text-left rounded-xl border p-4 bg-white hover:bg-gray-50 transition',
              selectedTint === option.id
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
          disabled={!selectedTint}
        >
          Continue to ceramic options
        </button>
      </div>
    </div>
  )
}

