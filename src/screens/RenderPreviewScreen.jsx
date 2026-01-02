const handleGeneratePreview = async () => {
  if (!hasUploads) {
    setErrorMessage("Please upload at least one vehicle photo before generating a preview.");
    return;
  }

  setIsLoading(true);
  setErrorMessage("");

  // Grab FIRST uploaded image only
  const firstPhoto = uploadedFiles[0];
  const imageBase64 = getBase64FromPhoto(firstPhoto);

  if (!imageBase64) {
    setErrorMessage("Could not read your photo. Please re-upload it.");
    setIsLoading(false);
    return;
  }

  // One-value tint → backend expects { front: %, rear: %, windshield: % }
  const tintValue = Number(effectiveTint.frontWindows) || 0;

  const payload = {
    imageBase64,
    tintConfig: {
      front: tintValue,
      rear: tintValue,
      windshield: 0
    },
    ceramicPackage: selectedCeramic || "NONE"
  };

  try {
    const response = await fetch(import.meta.env.VITE_PREVIEW_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error("Preview failed");

    const data = await response.json();
    setPreviewData(data);
    setViewMode("after");
  } catch (err) {
    setErrorMessage("Preview could not be generated. Please try again.");
  } finally {
    setIsLoading(false);
  }
};

