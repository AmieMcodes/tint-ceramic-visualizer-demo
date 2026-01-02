export default function MainLayout({ children }) {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="p-4 bg-white shadow">
<h1 className="text-xl font-semibold">Tint &amp; Ceramic Visualizer (Demo)</h1>
      </header>

      <main className="p-4">
        {children}
      </main>
    </div>
  )
}

