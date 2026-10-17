// Tai bo ba giay to KYC (mat truoc CCCD, mat sau, chan dung) len kho rieng tu cua backend.
import { ImageAsset, uploadKycDocument } from '../api/uploads';

export type DocKey = 'front' | 'back' | 'selfie';
export const DOC_ORDER: DocKey[] = ['front', 'back', 'selfie'];
export const DOC_TYPE: Record<DocKey, 'ID_FRONT' | 'ID_BACK' | 'SELFIE'> = { front: 'ID_FRONT', back: 'ID_BACK', selfie: 'SELFIE' };
export const DOC_NAME: Record<DocKey, string> = { front: 'mặt trước CCCD', back: 'mặt sau CCCD', selfie: 'ảnh chân dung' };

/** Khoa da tai xong theo tung anh: gui lai sau loi mang khong phai tai lai anh da len. */
export type UploadedCache = Partial<Record<DocKey, { uri: string; key: string }>>;

export class DocUploadError extends Error {
  constructor(public doc: DocKey, public cause: unknown) {
    const reason = cause instanceof Error && cause.message ? ` (${cause.message})` : ' Kiểm tra mạng rồi thử lại.';
    super(`Không tải được ${DOC_NAME[doc]}.${reason}`);
    this.name = 'DocUploadError';
  }
}

export type KycDocuments = { documentType: 'ID_FRONT' | 'ID_BACK' | 'SELFIE'; storageKey: string }[];

/**
 * Tai lan luot 3 anh (anh nao da co trong `cache` voi dung uri do thi bo qua) va tra ve mang `documents`
 * cho POST /partner-registration hoac PUT /partner/me/documents. Nem DocUploadError chi ro anh nao hong.
 */
export async function uploadKycSet(
  picked: Record<DocKey, ImageAsset>,
  cache: UploadedCache,
  onProgress?: (done: number) => void,
): Promise<KycDocuments> {
  const documents: KycDocuments = [];
  let done = 0;
  onProgress?.(0);
  for (const k of DOC_ORDER) {
    const asset = picked[k];
    let key = cache[k]?.uri === asset.uri ? cache[k]!.key : undefined;
    if (!key) {
      try {
        key = await uploadKycDocument(asset);
      } catch (e) {
        throw new DocUploadError(k, e);
      }
      cache[k] = { uri: asset.uri, key };
    }
    documents.push({ documentType: DOC_TYPE[k], storageKey: key });
    onProgress?.(++done);
  }
  return documents;
}
