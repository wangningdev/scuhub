import { createWorker, OEM } from "tesseract.js";
import { dirname, join } from "node:path";
import language from "@tesseract.js-data/chi_sim";

try {
  const worker = await createWorker("chi_sim", OEM.LSTM_ONLY, {
    langPath: join(dirname(language.langPath), "4.0.0_best_int"),
    gzip: true,
    cacheMethod: "readOnly",
  });
  await worker.terminate();
  console.log("ocr_ready");
} catch {
  console.error("ocr_failed");
  process.exitCode = 1;
}
