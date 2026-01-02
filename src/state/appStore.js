// Simple global store for the Car Detail App
// This handles: uploads, tint choices, ceramic package, and AI result image.

import { create } from "zustand";

const initialTint = {
  windshield: "",
  front: "",
  back: "",
};

export const useAppStore = create((set) => ({
  // Uploaded vehicle photos (File objects)
  uploadedFiles: [],

  // Tint selection
  tint: initialTint,

  // Ceramic selection
  ceramic: null,

  // AI result image returned from backend (base64 string, no prefix)
  aiResultImageBase64: null,

  // === Setters ===
  setUploadedFiles: (files) => set({ uploadedFiles: files }),

  setTint: (tint) => set({ tint }),

  setCeramic: (value) => set({ ceramic: value }),

  setAiResultImageBase64: (base64String) =>
    set({ aiResultImageBase64: base64String }),

  // Optional reset
  resetAll: () =>
    set({
      uploadedFiles: [],
      tint: initialTint,
      ceramic: null,
      aiResultImageBase64: null,
    }),
}));

