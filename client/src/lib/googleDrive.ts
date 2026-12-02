// ============================================================
// googleDrive.ts — Upload automatique de PDF vers Google Drive
// Via le même Google Apps Script que la synchronisation Sheets
//
// Nomenclature : YYYYMMDD_Site_Client_Createur_Type.pdf
// Dossier Drive : RAPPORTS_EVAPLANT_V2 / <site> (un dossier par site)
// ============================================================

import { getPompageTest, getSuiviReport } from "./db";
import type { AnnotatedPhoto, PompageTest, SuiviReport } from "./types";

const APPS_SCRIPT_URL =
  import.meta.env.VITE_APPS_SCRIPT_URL ??
  "https://script.google.com/macros/s/AKfycbyVIkNEFUN3xtdmjlGGoyNlYvtFTHYF_LkrZCbRo_ac0DEqTt2BOjMclyzD5IQhw5aA/exec";

const PHOTO_JOB = "evaplant:photos:";
const running = new Map<string, Promise<void>>();

function collectPhotos(value: unknown): AnnotatedPhoto[] {
  if (!value || typeof value !== "object") return [];
  if ("dataUrl" in value && typeof value.dataUrl === "string" && "id" in value) {
    return [value as AnnotatedPhoto];
  }
  return Object.values(value).flatMap(collectPhotos);
}

async function uploadPhotos(record: SuiviReport | PompageTest) {
  const photos = collectPhotos(record);
  for (const photo of photos) {
    const image = new Image();
    image.src = photo.dataUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Conversion PNG indisponible");
    context.drawImage(image, 0, 0);
    const result = await fetch(APPS_SCRIPT_URL, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ action: "uploadPhotoPng", site: record.context.site,
        recordId: record.id, photoId: photo.id, base64: canvas.toDataURL("image/png").split(",")[1] }),
    });
    const ack = await result.json();
    if (!result.ok || ack.status !== "success" || ack.photoId !== photo.id) {
      throw new Error("Photos PNG en attente de confirmation par Google Drive.");
    }
  }
}

export function syncProjectPhotos(record: SuiviReport | PompageTest): Promise<void> {
  if (!collectPhotos(record).length) return Promise.resolve();
  const key = PHOTO_JOB + record.id;
  const previous = running.get(key);
  if (previous) return previous;
  localStorage.setItem(key, "reportNumber" in record ? "suivi" : "pompage");
  const job = uploadPhotos(record).then(() => localStorage.removeItem(key)).finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

export async function retryPendingPhotos() {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(PHOTO_JOB))) {
    const id = key.slice(PHOTO_JOB.length);
    const record = localStorage.getItem(key) === "suivi" ? await getSuiviReport(id) : await getPompageTest(id);
    if (record) await syncProjectPhotos(record).catch(() => {});
    else localStorage.removeItem(key);
  }
}

export type DriveUploadResult =
  | { success: true; fileId: string; fileUrl: string; filename: string; folderName: string }
  | { success: false; error: string };

export interface DriveUploadOptions {
  base64: string;
  site: string;
  client?: string;
  operator?: string;
  date?: string;
  reportType?: "Suivi" | "Pompage";
}

/**
 * Envoie un PDF en base64 vers Google Drive via Apps Script.
 *
 * Le script Apps Script :
 * 1. Construit le nom de fichier : YYYYMMDD_Site_Client_Createur_Type.pdf
 * 2. Trouve ou crée le sous-dossier <site> dans RAPPORTS_EVAPLANT_V2
 * 3. Dépose le fichier dans ce sous-dossier
 */
export async function uploadPdfToDrive(
  options: DriveUploadOptions
): Promise<DriveUploadResult> {
  if (!APPS_SCRIPT_URL) {
    return { success: false, error: "URL Apps Script non configurée" };
  }

  const { base64, site, client = "", operator = "", date = "", reportType = "Suivi" } = options;

  console.log("[GoogleDrive] ▶ Upload PDF →", site, "|", client, "|", operator, "|", date, "|", reportType);

  try {
    const body = JSON.stringify({
      action: "uploadPdf",
      base64,
      site,
      client,
      operator,
      date,
      reportType,
    });

    const response = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("[GoogleDrive] ✗ HTTP", response.status, errText);
      return { success: false, error: `Erreur HTTP ${response.status}` };
    }

    let json: {
      status?: string;
      fileId?: string;
      fileUrl?: string;
      filename?: string;
      folderName?: string;
      message?: string;
    } = {};

    try {
      json = await response.json();
    } catch {
      console.warn("[GoogleDrive] ⚠ Réponse non-JSON");
      return { success: false, error: "Réponse inattendue du serveur" };
    }

    if (json.status === "success" && json.fileId) {
      console.log("[GoogleDrive] ✓ PDF uploadé →", json.filename, "→", json.fileUrl);
      return {
        success: true,
        fileId: json.fileId,
        fileUrl: json.fileUrl ?? "",
        filename: json.filename ?? "",
        folderName: json.folderName ?? site,
      };
    }

    console.error("[GoogleDrive] ✗ Erreur Apps Script:", json.message);
    return {
      success: false,
      error: json.message ?? "Erreur inconnue lors de l'upload",
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("[GoogleDrive] ✗ Erreur réseau:", errorMsg);
    return { success: false, error: `Erreur réseau: ${errorMsg}` };
  }
}
