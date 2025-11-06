export const ensureMediaStream = async (videoElement: HTMLVideoElement | null): Promise<MediaStream | null> => {
  if (!videoElement) {
    console.error('Video element is not available');
    return null;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: 640,
        height: 480,
        facingMode: 'user',
      },
    });
    videoElement.srcObject = stream;
    await videoElement.play();
    return stream;
  } catch (error) {
    console.error('Error accessing camera:', error);
    return null;
  }
};

export const stopMediaStream = (videoElement: HTMLVideoElement | null) => {
  if (!videoElement) return;
  
  const stream = videoElement.srcObject as MediaStream;
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    videoElement.srcObject = null;
  }
};