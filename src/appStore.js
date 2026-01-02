// src/appStore.js
import { create } from "zustand";

export const useAppStore = create((set) => ({
  uploadedFiles: [],
  tint: {
    windshield: "",
    front: "",
    back: "",
  },
  ceramic: "",

  setUploadedFiles: (files) =>
    set({
      uploadedFiles: files,
    }),

  setTint: (update) =>
    set((state) => ({
      tint: {
        ...state.tint,
        ...update,
      },
    })),

  setCeramic: (value) =>
    set({
      ceramic: value,
    }),

  setAiResultImageBase64: (value) =>
    set({
      aiResultImageBase64: value,
    }),
}));

