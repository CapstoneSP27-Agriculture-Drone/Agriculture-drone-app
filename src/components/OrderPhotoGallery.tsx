import { useState, useMemo } from "react";
import {
  View,
  Text,
  Image,
  Modal,
  StyleSheet,
  ScrollView,
  Dimensions,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Tap as TouchableOpacity } from "../ui/Tap";
import { resolveImageUrls } from "../api/uploads";
import { getAccessToken } from "../api/client";

export interface ImagePreviewModalProps {
  visible: boolean;
  urls: string[];
  initialIndex?: number;
  title?: string;
  onClose: () => void;
}

/**
 * Fullscreen Lightbox Modal xem chi tiết ảnh sự cố xe:
 * - Nền tối mờ rgba(0,0,0,0.92)
 * - Chế độ resizeMode="contain" toàn khung nhìn
 * - Hỗ trợ chuyển ảnh Trước / Tiếp theo kèm bộ đếm 1 / N
 * - Hỗ trợ nút Đóng (X) lớn góc trên bên phải và nút Back cứng trên Android (onRequestClose)
 */
export function ImagePreviewModal({
  visible,
  urls,
  initialIndex = 0,
  title = "Ảnh hiện trường sự cố",
  onClose,
}: ImagePreviewModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [loadingMap, setLoadingMap] = useState<Record<number, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<number, boolean>>({});

  // Đồng bộ index khi mở modal ở ảnh được chọn
  const safeIndex =
    urls.length === 0 ? 0 : Math.min(Math.max(0, currentIndex), urls.length - 1);
  const activeUrl = urls[safeIndex];
  const token = getAccessToken();

  const handlePrev = () => {
    if (urls.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + urls.length) % urls.length);
  };

  const handleNext = () => {
    if (urls.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % urls.length);
  };

  if (!visible || urls.length === 0) return null;

  const { width: winWidth, height: winHeight } = Dimensions.get("window");
  const isRemoteUpload =
    !!activeUrl &&
    (activeUrl.startsWith("http://") || activeUrl.startsWith("https://")) &&
    activeUrl.includes("/uploads/");

  const imageSource = isRemoteUpload && token
    ? { uri: activeUrl, headers: { Authorization: `Bearer ${token}` } }
    : { uri: activeUrl };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onShow={() => setCurrentIndex(initialIndex)}
      onRequestClose={onClose}
    >
      <View style={s.modalBackdrop}>
        <SafeAreaView style={s.modalSafe}>
          {/* Thanh điều khiển phía trên: Tiêu đề + Bộ đếm 1 / N + Nút Đóng (X) */}
          <View style={s.topBar}>
            <View style={s.counterBadge}>
              <Ionicons name="images-outline" size={15} color="#FFFFFF" />
              <Text style={s.counterText}>
                {safeIndex + 1} / {urls.length}
              </Text>
            </View>
            <Text style={s.modalTitle} numberOfLines={1}>
              {title}
            </Text>
            <TouchableOpacity
              accessibilityLabel="Đóng ảnh phóng to"
              style={s.closeBtn}
              onPress={onClose}
            >
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Khung hiển thị ảnh chính toàn màn hình */}
          <View style={s.viewerArea}>
            {!!activeUrl && !errorMap[safeIndex] ? (
              <>
                <Image
                  key={activeUrl}
                  source={imageSource}
                  style={{ width: winWidth, height: winHeight * 0.72 }}
                  resizeMode="contain"
                  onLoadStart={() =>
                    setLoadingMap((m) => ({ ...m, [safeIndex]: true }))
                  }
                  onLoadEnd={() =>
                    setLoadingMap((m) => ({ ...m, [safeIndex]: false }))
                  }
                  onError={() =>
                    setErrorMap((m) => ({ ...m, [safeIndex]: true }))
                  }
                />
                {loadingMap[safeIndex] && (
                  <View style={s.loadingOverlay} pointerEvents="none">
                    <ActivityIndicator size="large" color="#FFFFFF" />
                  </View>
                )}
              </>
            ) : (
              <View style={s.brokenBox}>
                <Ionicons name="image-outline" size={44} color="#94A3B8" />
                <Text style={s.brokenText}>Không tải được ảnh này</Text>
              </View>
            )}

            {/* Nút chuyển ảnh Trước / Tiếp theo nếu có từ 2 ảnh trở lên */}
            {urls.length > 1 && (
              <>
                <TouchableOpacity
                  accessibilityLabel="Ảnh trước đó"
                  style={[s.navArrow, s.navLeft]}
                  onPress={handlePrev}
                >
                  <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityLabel="Ảnh tiếp theo"
                  style={[s.navArrow, s.navRight]}
                  onPress={handleNext}
                >
                  <Ionicons name="chevron-forward" size={26} color="#FFFFFF" />
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* Dãy thumbnail nhỏ phía dưới để chọn nhanh khi có nhiều ảnh */}
          {urls.length > 1 && (
            <View style={s.bottomStrip}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.bottomStripContent}
              >
                {urls.map((u, idx) => {
                  const active = idx === safeIndex;
                  return (
                    <TouchableOpacity
                      key={`${u}-${idx}`}
                      style={[
                        s.stripThumbWrap,
                        active && s.stripThumbWrapActive,
                      ]}
                      onPress={() => setCurrentIndex(idx)}
                    >
                      <Image
                        source={{ uri: u }}
                        style={s.stripThumb}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export interface OrderPhotoGalleryProps {
  photoUrls?: (string | null | undefined)[] | null;
  label?: string;
  thumbSize?: number;
  accentColor?: string;
}

/**
 * Component hiển thị hàng ngang ảnh đính kèm của đơn hàng kèm kính lúp gợi ý.
 * Tự động chuẩn hóa URL qua resolveImageUrls() và mở ImagePreviewModal khi bấm vào ảnh.
 */
export function OrderPhotoGallery({
  photoUrls,
  label = "Ảnh hiện trường khách gửi",
  thumbSize = 76,
  accentColor = "#1565C0",
}: OrderPhotoGalleryProps) {
  const resolvedUrls = useMemo(() => resolveImageUrls(photoUrls), [photoUrls]);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});
  const token = getAccessToken();

  if (resolvedUrls.length === 0) return null;

  return (
    <View style={s.galleryContainer}>
      {!!label && (
        <View style={s.galleryHeader}>
          <View style={s.galleryTitleRow}>
            <Ionicons name="images-outline" size={15} color={accentColor} />
            <Text style={s.galleryLabel}>
              {label} ({resolvedUrls.length})
            </Text>
          </View>
          <Text style={s.galleryHint}>Chạm vào ảnh để phóng to</Text>
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.thumbList}
      >
        {resolvedUrls.map((url, idx) => {
          const isRemoteUpload =
            (url.startsWith("http://") || url.startsWith("https://")) &&
            url.includes("/uploads/");
          const source =
            isRemoteUpload && token
              ? { uri: url, headers: { Authorization: `Bearer ${token}` } }
              : { uri: url };

          return (
            <TouchableOpacity
              key={`${url}-${idx}`}
              accessibilityLabel={`Phóng to ảnh hiện trường ${idx + 1}`}
              style={[
                s.thumbCard,
                { width: thumbSize, height: thumbSize },
              ]}
              onPress={() => setPreviewIdx(idx)}
            >
              {!failedIndices[idx] ? (
                <Image
                  source={source}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  onError={() =>
                    setFailedIndices((prev) => ({ ...prev, [idx]: true }))
                  }
                />
              ) : (
                <View style={s.thumbFallback}>
                  <Ionicons name="image-outline" size={22} color="#64748B" />
                  <Text style={s.thumbFallbackText}>Ảnh {idx + 1}</Text>
                </View>
              )}

              {/* Biểu tượng kính lúp ở góc dưới phải gợi ý bấm vào để phóng to */}
              <View style={s.zoomBadge}>
                <Ionicons name="search" size={12} color="#FFFFFF" />
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ImagePreviewModal
        visible={previewIdx !== null}
        urls={resolvedUrls}
        initialIndex={previewIdx ?? 0}
        onClose={() => setPreviewIdx(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  galleryContainer: {
    marginTop: 6,
    gap: 6,
  },
  galleryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  galleryTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  galleryLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
  },
  galleryHint: {
    fontSize: 11,
    color: "#64748B",
    fontStyle: "italic",
  },
  thumbList: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 2,
  },
  thumbCard: {
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#E2E8F0",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    position: "relative",
  },
  thumbFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
    gap: 2,
  },
  thumbFallbackText: {
    fontSize: 10,
    color: "#64748B",
    fontWeight: "600",
  },
  zoomBadge: {
    position: "absolute",
    bottom: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.92)",
  },
  modalSafe: {
    flex: 1,
    justifyContent: "space-between",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  counterBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  counterText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  modalTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 14,
    fontWeight: "700",
    color: "#E2E8F0",
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  viewerArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  brokenBox: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
  brokenText: {
    fontSize: 14,
    color: "#CBD5E1",
    fontWeight: "600",
  },
  navArrow: {
    position: "absolute",
    top: "50%",
    marginTop: -24,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(15, 23, 42, 0.68)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  navLeft: {
    left: 14,
  },
  navRight: {
    right: 14,
  },
  bottomStrip: {
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  bottomStripContent: {
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    flexGrow: 1,
  },
  stripThumbWrap: {
    width: 56,
    height: 56,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(255, 255, 255, 0.25)",
    opacity: 0.65,
  },
  stripThumbWrapActive: {
    borderColor: "#FF6D00",
    opacity: 1,
  },
  stripThumb: {
    width: "100%",
    height: "100%",
  },
});
