import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { VaultImageItem } from '../types/vault';
import {
  deleteStandardImage,
  downloadImageAsset,
  formatShortTimestamp,
  uploadStandardImage,
} from '../services/vaultApi';

interface ImagesSectionProps {
  images: VaultImageItem[];
  onSaveImages: (next: VaultImageItem[]) => Promise<void>;
  focusedImageId?: string | null;
}

export const ImagesSection: React.FC<ImagesSectionProps> = ({
  images,
  onSaveImages,
  focusedImageId,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [selectedImage, setSelectedImage] = useState<VaultImageItem | null>(
    null
  );
  const [nameDraft, setNameDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [renamingCardId, setRenamingCardId] = useState<string | null>(null);
  const [cardNameDraft, setCardNameDraft] = useState('');

  useEffect(() => {
    if (!focusedImageId) return;
    const match = images.find((img) => img.id === focusedImageId);
    if (match) {
      setSelectedImage(match);
      setNameDraft(match.fileName);
      setDescDraft(match.description);
      setConfirmDelete(false);
    }
  }, [focusedImageId, images]);

  const openImageModal = (item: VaultImageItem) => {
    setSelectedImage(item);
    setNameDraft(item.fileName);
    setDescDraft(item.description);
    setSavedFlash(false);
    setConfirmDelete(false);
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadError(null);
    setUploading(true);
    try {
      const uploadedItems: VaultImageItem[] = [];
      for (const file of files) {
        const res = await uploadStandardImage(file);
        const now = Date.now();
        uploadedItems.push({
          id: res.id,
          fileName: res.fileName,
          mimeType: res.mimeType,
          mediaUrl: res.mediaUrl,
          description: '',
          createdAt: now,
          updatedAt: now,
        });
      }
      await onSaveImages([...uploadedItems, ...images]);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to upload image.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!selectedImage) return;
    const nextFileName = nameDraft.trim() || selectedImage.fileName;
    const trimmedDesc = descDraft.trim();
    const updated: VaultImageItem = {
      ...selectedImage,
      fileName: nextFileName,
      description: trimmedDesc,
      updatedAt: Date.now(),
    };
    const next = images.map((img) =>
      img.id === selectedImage.id ? updated : img
    );
    await onSaveImages(next);
    setSelectedImage(updated);
    setNameDraft(updated.fileName);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1800);
  };

  const handleSaveCardRename = async (item: VaultImageItem) => {
    const trimmed = cardNameDraft.trim();
    if (!trimmed || trimmed === item.fileName) {
      setRenamingCardId(null);
      return;
    }
    const updated: VaultImageItem = {
      ...item,
      fileName: trimmed,
      updatedAt: Date.now(),
    };
    const next = images.map((img) => (img.id === item.id ? updated : img));
    await onSaveImages(next);
    if (selectedImage?.id === item.id) {
      setSelectedImage(updated);
      setNameDraft(updated.fileName);
    }
    setRenamingCardId(null);
  };

  const handleDeleteImage = async () => {
    if (!selectedImage) return;
    await deleteStandardImage(selectedImage.id).catch(() => undefined);
    const next = images.filter((img) => img.id !== selectedImage.id);
    await onSaveImages(next);
    setSelectedImage(null);
    setConfirmDelete(false);
  };

  const handleDownloadImage = async (item: VaultImageItem) => {
    setUploadError(null);
    try {
      await downloadImageAsset(item.mediaUrl, item.fileName, item.mimeType);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to download image.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Images
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            A clean personal gallery for images and optional notes.
          </p>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleUploadFiles}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-sm text-rose-700 dark:text-rose-300">
          {uploadError}
        </div>
      )}

      {images.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
          <ImageIcon className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
          <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
            No images uploaded yet
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            Upload one or multiple images directly from your device.
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Image</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {images.map((item) => {
            const isRenaming = renamingCardId === item.id;
            return (
              <div
                key={item.id}
                className="group rounded-xl overflow-hidden bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => openImageModal(item)}
                  aria-label={`View ${item.fileName}`}
                  className="aspect-[4/3] w-full bg-slate-100 dark:bg-[#0B0D12] overflow-hidden block"
                >
                  <img
                    src={item.mediaUrl}
                    alt={item.description || item.fileName}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                </button>
                <div className="px-3 py-2.5 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  {isRenaming ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={cardNameDraft}
                        onChange={(e) => setCardNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveCardRename(item);
                          } else if (e.key === 'Escape') {
                            setRenamingCardId(null);
                          }
                        }}
                        autoFocus
                        aria-label="Image download name"
                        placeholder="Image name..."
                        className="flex-1 min-w-0 px-2 py-1 rounded-md text-xs bg-slate-50 dark:bg-[#0B0D12] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCardRename(item)}
                        aria-label="Save image name"
                        className="p-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCardId(null)}
                        aria-label="Cancel rename"
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate"
                          title={item.fileName}
                        >
                          {item.fileName}
                        </p>
                        {item.description && (
                          <p
                            className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5"
                            title={item.description}
                          >
                            {item.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingCardId(item.id);
                            setCardNameDraft(item.fileName);
                          }}
                          title="Rename image"
                          aria-label={`Rename ${item.fileName}`}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadImage(item)}
                          aria-label={`Download ${item.fileName}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Viewer Modal */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={() => setSelectedImage(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xl grid grid-cols-1 lg:grid-cols-12"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lg:col-span-8 bg-slate-100 dark:bg-[#0B0D12] flex items-center justify-center p-4 min-h-[280px] max-h-[75vh]">
              <img
                src={selectedImage.mediaUrl}
                alt={selectedImage.description || selectedImage.fileName}
                className="max-w-full max-h-[70vh] rounded-lg object-contain"
              />
            </div>

            <div className="lg:col-span-4 p-5 flex flex-col justify-between gap-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {selectedImage.fileName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      Added {formatShortTimestamp(selectedImage.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedImage(null)}
                    aria-label="Close image viewer"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="image-name-editor"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Image Name (used for download)
                    </label>
                    <input
                      id="image-name-editor"
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveDetails();
                        }
                      }}
                      placeholder="Enter download filename..."
                      className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="image-desc-editor"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Description (optional)
                    </label>
                    <textarea
                      id="image-desc-editor"
                      value={descDraft}
                      onChange={(e) => setDescDraft(e.target.value)}
                      rows={4}
                      placeholder="Add a caption, memory, or note..."
                      className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 resize-y"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSaveDetails()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savedFlash ? 'Saved' : 'Save Changes'}</span>
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                {confirmDelete ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      Permanently delete this image?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleDeleteImage}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                      >
                        Delete Image
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownloadImage(selectedImage)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Image</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
