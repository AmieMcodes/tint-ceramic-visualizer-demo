import { createContext, useContext, useState } from 'react'

const AppStateContext = createContext(null)

export function AppStateProvider({ children }) {
  const [uploadedFiles, setUploadedFiles] = useState([])
  const [selectedTint, setSelectedTint] = useState(null)
  const [selectedCeramic, setSelectedCeramic] = useState(null)

  const value = {
    uploadedFiles,
    setUploadedFiles,

    selectedTint,
    setSelectedTint,

    selectedCeramic,
    setSelectedCeramic,
  }

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  )
}

export function useAppState() {
  const ctx = useContext(AppStateContext)
  if (!ctx) {
    throw new Error('useAppState must be used inside <AppStateProvider>')
  }
  return ctx
}

