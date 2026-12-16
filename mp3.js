import {
  Input,
  ALL_FORMATS,
  BlobSource,
  Output,
  BufferTarget,
  Mp3OutputFormat,
  Conversion,
} from "mediabunny";
import { registerMp3Encoder } from "@mediabunny/mp3-encoder";

registerMp3Encoder();

export async function convert(file, update) {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  try {
    const audio = await input.getPrimaryAudioTrack();
    if (!audio) throw Error("No audio");
    const seconds = await audio.computeDuration();
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 3600)
      throw new RangeError();
    const output = new Output({
      format: new Mp3OutputFormat(),
      target: new BufferTarget(),
    });
    const job = await Conversion.init({
      input,
      output,
      tracks: "primary",
      video: { discard: true },
      audio: {
        codec: "mp3",
        bitrate: 128000,
        numberOfChannels: 2,
        sampleRate: 44100,
      },
      showWarnings: false,
    });
    if (!job.isValid) throw Error("Unsupported format");
    job.onProgress = (progress) =>
      update(Math.min(99, Math.floor(progress * 100)));
    await job.execute();
    if (!output.target.buffer?.byteLength) throw Error("Empty output");
    return new Blob([output.target.buffer], { type: "audio/mpeg" });
  } finally {
    input.dispose();
  }
}

export async function saveMp3(blob, name, music) {
  if (!music) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name + ".mp3";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  // Send bounded chunks across the Capacitor bridge instead of one large JSON string.
  const size = 192 * 1024;
  for (let offset = 0; offset < blob.size; offset += size) {
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob.slice(offset, offset + size));
    });
    const result = await music.saveMp3({
      name,
      data,
      offset,
      total: blob.size,
    });
    if (result.song) return result.song;
  }
  throw Error("Incomplete transfer");
}
