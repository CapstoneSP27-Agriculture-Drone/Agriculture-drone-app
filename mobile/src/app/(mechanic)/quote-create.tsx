/**
 * MechanicQuoteCreateScreen — Native
 * Lập báo giá cho đơn thật: dịch vụ khách chọn (giá niêm yết của hệ thống) + hạng mục thợ tự thêm.
 * Phí gọi thợ và phí di chuyển do backend tự cộng. Sau khi khách duyệt có thể gửi báo giá bổ sung (RB-42).
 */
import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform, AppState, Alert } from "react-native";
import { Tap as TouchableOpacity } from "../../ui/Tap";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { useAuth, isPartnerOrderActive } from "../../stores/AuthContext";
import { useCatalog } from "../../stores/CatalogContext";
import { formatVND, calcCommissionFee, PLATFORM_COMMISSION_RATE } from "../../domain/money";
import { ORDER_STATUS_LABEL, isTerminal } from "../../domain/status";
import { sendQuote, completeOrder, QuoteLineInput } from "../../api/partner";
import { cancelOrder, confirmPayment, getOrder, getOrderStatus, Order, QuoteItem } from "../../api/orders";
import { ServiceItem } from "../../types";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";
import { OrderPhotoGallery } from "../../components/OrderPhotoGallery";

const partnerPalette = AuthPalettes.partner;
const POLL_MS = 4000;

type Group = "fixed" | "parts" | "extra";
type Line = {
  id: string; name: string; price: number; checked: boolean; required: boolean;
  type: QuoteLineInput["itemType"]; group: Group; custom?: boolean;
};

/** Dòng báo giá sinh từ đơn thật: phí gọi thợ + dịch vụ chính + dịch vụ phụ khách chọn (giá niêm yết). */
function linesFromOrder(
  callOutFee: number, serviceId: string, extraServiceIds: string[], svc: (code: string) => ServiceItem | undefined,
): Line[] {
  const main = svc(serviceId);
  return [
    { id: "callout", name: "Phí gọi thợ (khách đã xác nhận)", price: callOutFee, checked: true, required: true, type: "SURCHARGE", group: "fixed" },
    { id: `svc:${serviceId}`, name: main?.name ?? serviceId, price: main?.price ?? 0, checked: true, required: true, type: "LABOR", group: "fixed" },
    ...extraServiceIds.map((code): Line => {
      const e = svc(code);
      return { id: `svc:${code}`, name: `${e?.name ?? code} (khách chọn thêm)`, price: e?.price ?? 0, checked: true, required: false, type: "LABOR", group: "fixed" };
    }),
  ];
}

/**
 * Báo giá bổ sung chứa TOÀN BỘ giá trị đơn (RB-42): điền sẵn các dòng của bản khách đã duyệt để thợ chỉ việc thêm phần
 * phát sinh. Phí gọi thợ và phí di chuyển do backend tự cộng nên không nằm trong danh sách gửi đi.
 */
function linesFromApproved(callOutFee: number, approved: QuoteItem[]): Line[] {
  const kept = approved
    .filter((i) => i.itemType !== "TRAVEL")
    .map((i): Line => ({
      id: i.serviceId ? `svc:${i.serviceId}` : `q:${i.lineNo}`,
      name: i.description,
      price: i.itemType === "DISCOUNT" ? -i.lineAmount : i.lineAmount,
      checked: true,
      required: false,
      type: i.itemType,
      group: i.itemType === "PART" ? "parts" : i.itemType === "SURCHARGE" || i.itemType === "DISCOUNT" ? "extra" : "fixed",
    }));
  return [
    { id: "callout", name: "Phí gọi thợ (khách đã xác nhận)", price: callOutFee, checked: true, required: true, type: "SURCHARGE", group: "fixed" },
    ...kept,
  ];
}

const GROUP_META = {
  fixed: { title: "Phí cố định", icon: "shield-checkmark" },
  parts: { title: "Linh kiện phụ tùng", icon: "build" },
  extra: { title: "Phụ phí & ưu đãi", icon: "ellipsis-horizontal-circle" },
} as const;

export default function QuoteCreateScreen() {
  const layout = useResponsiveLayout();
  const { orderId: routeOrderId } = useLocalSearchParams<{ orderId?: string }>();
  const { activeOrder, setActiveOrder, refreshPartner, profile, jobs } = useAuth();
  const [cachedOrder, setCachedOrder] = useState<Order | null>(() => activeOrder);
  const [recovering, setRecovering] = useState(false);
  // Đơn bị hủy do khách từ chối báo giá, còn khoản phí kiểm tra chờ thợ xác nhận đã thu.
  const [declined, setDeclined] = useState<Order | null>(null);
  const [collecting, setCollecting] = useState(false);
  const { findService } = useCatalog();
  const homeRoute = profile?.partnerType === "SHOP" ? "/(mechanic)/shop" : "/(mechanic)/dashboard";

  useEffect(() => {
    if (activeOrder && isPartnerOrderActive(activeOrder.status)) {
      setCachedOrder(activeOrder);
    }
  }, [activeOrder]);

  const live = (activeOrder && isPartnerOrderActive(activeOrder.status) ? activeOrder : null) ?? cachedOrder;
  const fallbackOrderId = routeOrderId || jobs.find((j) => isPartnerOrderActive(j.orderStatus))?.orderId;

  useEffect(() => {
    if (live || !fallbackOrderId) return;
    let cancelled = false;
    setRecovering(true);
    getOrder(fallbackOrderId)
      .then((fetched) => {
        if (cancelled) return;
        if (isPartnerOrderActive(fetched.status)) {
          setCachedOrder(fetched);
          setActiveOrder(fetched);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRecovering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [live, fallbackOrderId, setActiveOrder]);

  const [items, setItems] = useState<Line[]>(() =>
    !live ? [] : live.quote?.status === "APPROVED" && live.quote.items.length > 0
      ? linesFromApproved(live.callOutFee, live.quote.items)
      : linesFromOrder(live.callOutFee, live.serviceId, live.extraServiceIds, findService)
  );
  const [draftType, setDraftType] = useState<"PART" | "SURCHARGE" | "DISCOUNT">("PART");
  const [draftName, setDraftName] = useState("");
  const [draftAmount, setDraftAmount] = useState("");
  const customCounter = useRef(0);
  const [isSent, setIsSent] = useState(live ? live.status !== "CHECKING" : false);
  const [revising, setRevising] = useState(false);
  const [sending, setSending] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset toàn bộ hạng mục báo giá khi thợ chuyển sang xử lý đơn hàng mới hoặc khi vừa nạp xong đơn
  const prevOrderIdRef = useRef<string | undefined>(live?.id);
  useEffect(() => {
    if (live?.id && (live.id !== prevOrderIdRef.current || items.length === 0)) {
      prevOrderIdRef.current = live.id;
      setItems(
        live.quote?.status === "APPROVED" && live.quote.items.length > 0
          ? linesFromApproved(live.callOutFee, live.quote.items)
          : linesFromOrder(live.callOutFee, live.serviceId, live.extraServiceIds, findService)
      );
      setDraftType("PART");
      setDraftName("");
      setDraftAmount("");
      customCounter.current = 0;
      setIsSent(live.status !== "CHECKING");
      setRevising(false);
      setSending(false);
      setCompleting(false);
      setError(null);
    }
  }, [live, items.length, findService]);

  // Poll để biết khách đã duyệt / hủy chưa.
  useEffect(() => {
    if (!live) return;
    let inFlight = false;
    const id = setInterval(async () => {
      if (AppState.currentState !== "active" || inFlight) return;
      inFlight = true;
      try {
        if ((await getOrderStatus(live.id)).status === live.status) return;
        const o = await getOrder(live.id);
        if (o.status === "CANCELLED" && o.payment?.status === "PENDING" && (o.cancellationReason ?? "").startsWith("QUOTE_DECLINED")) {
          setDeclined(o);
          setCachedOrder(null);
          setActiveOrder(null);
          return;
        }
        setCachedOrder(o);
        setActiveOrder(o);
        if (isTerminal(o.status) || o.status === "REQUESTED") {
          Toast.show({ type: "info", text1: `Đơn ${o.orderCode}: ${ORDER_STATUS_LABEL[o.status] ?? o.status}.` });
          setCachedOrder(null);
          setActiveOrder(null);
          void refreshPartner();
          router.replace(homeRoute);
        }
      } catch { /* thử lại ở lần poll sau */ } finally {
        inFlight = false;
      }
    }, POLL_MS);
    return () => clearInterval(id);
  }, [live?.id, live?.status, homeRoute, refreshPartner, setActiveOrder]);

  if (declined) {
    const fee = declined.payment?.amount ?? declined.callOutFee;
    const rawReason = (declined.cancellationReason ?? "").replace(/^QUOTE_DECLINED:?\s*/, "").trim();
    const handleCollect = async () => {
      setCollecting(true);
      try {
        await confirmPayment(declined.id);
        Toast.show({ type: "success", text1: "Đã ghi nhận thu phí kiểm tra", text2: `${formatVND(fee)} đã được cộng vào thu nhập.` });
        setDeclined(null);
        void refreshPartner();
        router.replace(homeRoute);
      } catch (e: any) {
        Toast.show({ type: "error", text1: "Không xác nhận được", text2: e?.message ?? "Vui lòng thử lại." });
      } finally {
        setCollecting(false);
      }
    };
    return (
      <SafeAreaView style={[s.safe, { alignItems: "center", justifyContent: "center", gap: 14, padding: 24 }]}>
        <Ionicons name="close-circle" size={56} color="#B42318" />
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#172033", textAlign: "center" }}>
          Khách từ chối báo giá – Thu phí kiểm tra {formatVND(fee)}
        </Text>
        <Text style={{ color: "#5F6B7A", textAlign: "center" }}>
          Đơn {declined.orderCode} đã hủy. {rawReason ? `Lý do khách nêu: ${rawReason}.` : "Khách không đồng ý với báo giá đã gửi."}
          {"\n"}Hãy thu tiền mặt từ khách rồi bấm xác nhận để khoản này được tính vào thu nhập.
        </Text>
        <TouchableOpacity
          onPress={handleCollect}
          disabled={collecting}
          style={{ alignSelf: "stretch", minHeight: 52, borderRadius: 14, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" }}
        >
          {collecting ? <ActivityIndicator color="#FFF" /> : (
            <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 15 }}>ĐÃ THU {formatVND(fee)}</Text>
          )}
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (!live) {
    if (recovering || fallbackOrderId) {
      return (
        <SafeAreaView style={[s.safe, { alignItems: "center", justifyContent: "center", gap: 12 }]}>
          <ActivityIndicator size="large" color={partnerPalette.accent} />
          <Text style={{ color: "#5F6B7A", fontWeight: "600" }}>Đang tải thông tin đơn cứu hộ...</Text>
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={[s.safe, { alignItems: "center", justifyContent: "center", gap: 12 }]}>
        <Text>Chưa có đơn đang thực hiện.</Text>
        <TouchableOpacity onPress={() => router.replace(homeRoute)}>
          <Text style={{ color: partnerPalette.accent, fontWeight: "700" }}>Về bảng tin</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const approved = live.status === "IN_PROGRESS" || live.status === "PAUSED";
  const canCancel = ["ARRIVED", "CHECKING", "WAITING_FOR_APPROVAL", "ADDITIONAL_QUOTE", "PAUSED"].includes(live.status);
  const editable = !isSent || revising;
  const travelFee = live.travelFee ?? 0;
  const travelKm = live.travelDistanceKm ?? 0;
  const totalPrice = items.reduce((sum, it) => (it.checked ? sum + it.price : sum), 0) + travelFee;

  const toggle = (id: string) => {
    if (!editable) return;
    setItems((p) => p.map((it) => (it.id === id && !it.required ? { ...it, checked: !it.checked } : it)));
  };

  const draftValue = Number(draftAmount);
  const canAddDraft = draftName.trim().length > 0 && Number.isFinite(draftValue) && draftValue > 0;
  const addDraft = () => {
    if (!canAddDraft) return;
    customCounter.current += 1;
    const price = draftType === "DISCOUNT" ? -Math.round(draftValue) : Math.round(draftValue);
    setItems((p) => [...p, {
      id: `x:${customCounter.current}`, name: draftName.trim(), price, checked: true, required: false,
      type: draftType, group: draftType === "PART" ? "parts" : "extra", custom: true,
    }]);
    setDraftName("");
    setDraftAmount("");
  };

  const handleSend = async () => {
    setSending(true);
    setError(null);
    const lines: QuoteLineInput[] = items.filter((it) => it.checked && it.id !== "callout").map((it) => ({
      itemType: it.type,
      description: it.name,
      quantity: 1,
      unitPrice: Math.abs(it.price),
      serviceId: it.id.startsWith("svc:") ? it.id.slice(4) : undefined,
    }));
    try {
      await sendQuote(live.id, lines);
      const updated = await getOrder(live.id);
      setCachedOrder(updated);
      setActiveOrder(updated);
      setIsSent(true);
      setRevising(false);
      Toast.show({ type: "success", text1: "Đã gửi báo giá!", text2: "Chờ khách duyệt trên điện thoại…" });
    } catch (e: any) {
      setError(e.message ?? "Không gửi được báo giá.");
    } finally {
      setSending(false);
    }
  };

  const handleComplete = async () => {
    setCompleting(true);
    setError(null);
    try {
      const done = await completeOrder(live.id);
      Toast.show({ type: "success", text1: `Đã hoàn tất ${done.orderCode}`, text2: "Đã ghi nhận thu tiền mặt từ khách." });
      setCachedOrder(null);
      setActiveOrder(null);
      void refreshPartner();
      router.replace(homeRoute);
    } catch (e: any) {
      setError(e.message ?? "Không hoàn tất được.");
      setCompleting(false);
    }
  };

  const handleCancel = () => {
    Alert.alert(`Hủy đơn ${live.orderCode}?`, "Đơn của khách sẽ bị huỷ.", [
      { text: "Giữ đơn", style: "cancel" },
      {
        text: "Hủy đơn", style: "destructive", onPress: async () => {
          try {
            await cancelOrder(live.id, "Đối tác hủy đơn");
            setCachedOrder(null);
            setActiveOrder(null);
            void refreshPartner();
            router.replace(homeRoute);
          } catch (e: any) {
            setError(e.message ?? "Không thể hủy đơn.");
          }
        },
      },
    ]);
  };

  const renderGroup = (group: Group) => {
    const groupItems = items.filter((it) => it.group === group);
    if (groupItems.length === 0) return null;
    const meta = GROUP_META[group];
    const subtotal = groupItems.reduce((sum, it) => (it.checked ? sum + it.price : sum), 0);
    return (
      <View style={s.group} key={group}>
        <View style={s.groupHeader}>
          <Ionicons name={meta.icon as any} size={16} color={partnerPalette.accent} />
          <Text style={s.groupTitle}>{meta.title}</Text>
          <Text style={s.groupSubtotal}>{subtotal < 0 ? `-${formatVND(Math.abs(subtotal))}` : formatVND(subtotal)}</Text>
        </View>
        {groupItems.map((it) => (
          <TouchableOpacity key={it.id} style={[s.lineRow, !it.checked && s.lineUnchecked]} onPress={() => toggle(it.id)} activeOpacity={it.required ? 1 : 0.7}>
            <View style={[s.checkbox, it.checked && s.checkboxOn]}>
              {it.checked && <Ionicons name="checkmark" size={12} color="#FFF" />}
            </View>
            <Text style={s.lineName}>{it.name}</Text>
            <Text style={[s.linePrice, it.price < 0 && s.linePriceDiscount]}>
              {it.price < 0 ? `-${formatVND(Math.abs(it.price))}` : formatVND(it.price)}
            </Text>
            {editable && it.custom && (
              <TouchableOpacity accessibilityLabel={`Xóa ${it.name}`} onPress={() => setItems((p) => p.filter((x) => x.id !== it.id))} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color="#5F6B7A" />
              </TouchableOpacity>
            )}
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.safe}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity accessibilityLabel="Về bảng tin" style={s.backBtn} onPress={() => router.replace(homeRoute)}>
          <Ionicons name="arrow-back" size={22} color="#212121" />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerSub}>Biên bản giám định</Text>
          <Text style={s.headerTitle}>Tạo Báo Giá Minh Bạch</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={[s.scroll, layout.paddedContentStyle]} contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Customer + Note + Scene Photos */}
        <View style={s.custCard}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.custLabel}>Khách hàng:</Text>
            <Text style={s.custName}>{live.contactName ?? "Khách hàng"} ({live.contactPhone ?? live.orderCode})</Text>
            <Text style={s.custSub}>{live.orderCode} · {live.addressText}</Text>
            {!!live.note && (
              <Text style={s.custSub}>Ghi chú: "{live.note}"</Text>
            )}
            <OrderPhotoGallery
              photoUrls={live.photoUrls}
              label="Ảnh hiện trường khách gửi"
              thumbSize={72}
              accentColor={partnerPalette.accent}
            />
          </View>
        </View>

        {/* Fee breakdown */}
        <View style={s.breakCard}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <Text style={s.breakTitle}>Bảng kê chi phí</Text>
            <Text style={s.breakHint}>
              {editable ? "Bấm để chọn/bỏ" : `Đã gửi${live.quote?.revisionNo ? ` (bản ${live.quote.revisionNo})` : ""} — không sửa`}
            </Text>
          </View>
          {renderGroup("fixed")}
          {travelFee > 0 && (
            <View style={s.group}>
              <View style={s.groupHeader}>
                <Ionicons name="bicycle" size={16} color={partnerPalette.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={s.groupTitle}>Phí di chuyển</Text>
                  <Text style={s.breakHint}>{travelKm} km × đơn giá hệ thống · tự động</Text>
                </View>
                <Text style={s.groupSubtotal}>{formatVND(travelFee)}</Text>
              </View>
            </View>
          )}
          {renderGroup("parts")}
          {renderGroup("extra")}

          {editable && (
            <View style={s.addCard}>
              <Text style={s.groupTitle}>Thêm hạng mục</Text>
              <View style={s.typeRow}>
                {([["PART", "Linh kiện"], ["SURCHARGE", "Phụ phí"], ["DISCOUNT", "Giảm giá"]] as const).map(([t, label]) => (
                  <TouchableOpacity key={t} style={[s.typeChip, draftType === t && s.typeChipOn]} onPress={() => setDraftType(t)}>
                    <Text style={[s.typeChipText, draftType === t && s.typeChipTextOn]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput style={s.input} value={draftName} onChangeText={setDraftName} placeholder="Mô tả hạng mục (vd: Ruột xe 90/90-14)" placeholderTextColor="#9E9E9E" />
              <View style={s.amountRow}>
                <TextInput
                  style={[s.input, { flex: 1 }]}
                  value={draftAmount}
                  onChangeText={(v) => setDraftAmount(v.replace(/[^0-9]/g, ""))}
                  placeholder="Số tiền (₫)"
                  placeholderTextColor="#9E9E9E"
                  keyboardType="number-pad"
                />
                <TouchableOpacity style={[s.addBtn, !canAddDraft && s.addBtnDisabled]} onPress={addDraft} disabled={!canAddDraft}>
                  <Text style={s.addBtnText}>Thêm</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Total */}
          <View style={s.totalBox}>
            <Text style={s.totalLabel}>Tổng báo giá gửi khách</Text>
            <Text style={s.totalAmount}>{formatVND(totalPrice)}</Text>
          </View>
          <View style={s.commissionRow}>
            <Text style={s.commissionLabel}>Chiết khấu hệ thống ({Math.round(PLATFORM_COMMISSION_RATE * 100)}%)</Text>
            <Text style={s.commissionAmount}>-{formatVND(calcCommissionFee(totalPrice))}</Text>
          </View>
        </View>

        {/* Action buttons */}
        {error && <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View>}

        {editable ? (
          <View style={{ gap: 10 }}>
            <TouchableOpacity style={[s.sendBtn, sending && s.sendBtnLoading]} onPress={handleSend} disabled={sending}>
              {sending ? <ActivityIndicator color="#FFF" />
                : <><Ionicons name="send" size={20} color="#FFF" /><Text style={s.sendBtnText}>{revising ? "GỬI BÁO GIÁ BỔ SUNG" : "GỬI BÁO GIÁ CHO KHÁCH DUYỆT"} ({totalPrice.toLocaleString("vi-VN")} ₫)</Text></>
              }
            </TouchableOpacity>
            {revising && (
              <TouchableOpacity style={s.secondaryBtn} onPress={() => setRevising(false)}>
                <Text style={s.secondaryBtnText}>Hủy sửa, giữ bản đã duyệt</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {approved ? (
              <View style={s.approvedBanner}>
                <Ionicons name="checkmark-circle" size={20} color="#2E7D32" />
                <Text style={s.approvedText}>Khách đã chấp thuận báo giá{live.quote?.status === "APPROVED" ? ` ${formatVND(live.quote.totalAmount)}` : ""} trên ứng dụng!</Text>
              </View>
            ) : (
              <View style={s.waitingBanner}>
                <ActivityIndicator size="small" color={partnerPalette.accent} />
                <Text style={s.waitingText}>Đã gửi báo giá — đang chờ khách duyệt trên điện thoại…</Text>
              </View>
            )}
            {approved && (
              <TouchableOpacity
                style={s.secondaryBtn}
                onPress={() => {
                  if (live.quote?.status === "APPROVED") setItems(linesFromApproved(live.callOutFee, live.quote.items));
                  setRevising(true);
                }}
              >
                <Text style={s.secondaryBtnText}>Có phát sinh? Gửi báo giá bổ sung (khách duyệt lại)</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[s.completeBtn, (completing || !approved) && s.completeBtnDisabled]}
              onPress={handleComplete}
              disabled={completing || !approved}
            >
              {completing
                ? <ActivityIndicator color="#FFF" />
                : <><Ionicons name="checkmark-circle" size={22} color="#FFF" /><Text style={s.completeBtnText}>HOÀN TẤT SỬA CHỮA & THU TIỀN</Text></>
              }
            </TouchableOpacity>
            {canCancel && (
              <TouchableOpacity style={s.cancelBtn} onPress={handleCancel}>
                <Text style={s.cancelBtnText}>HỦY ĐƠN</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F8F9FA" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#FFF", borderBottomWidth: 1, borderBottomColor: "#F0F0F0" },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#F5F5F5", alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, paddingHorizontal: 8, alignItems: "center" },
  headerSub: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  headerTitle: { fontSize: 16, fontWeight: "700", color: "#212121" },
  scroll: { padding: 16, gap: 14, paddingBottom: 24 },
  custCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FFF", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#E0E0E0" },
  custLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  custName: { fontSize: 14, fontWeight: "700", color: "#212121", marginTop: 2 },
  custSub: { fontSize: 12, color: "#5F6B7A", marginTop: 2 },
  addCard: { borderWidth: 1, borderColor: "#BBDEFB", borderStyle: "dashed", borderRadius: 12, padding: 12, gap: 8, marginTop: 6 },
  typeRow: { flexDirection: "row", gap: 6 },
  typeChip: { flex: 1, minHeight: 36, borderRadius: 10, backgroundColor: "#F5F5F5", alignItems: "center", justifyContent: "center" },
  typeChipOn: { backgroundColor: partnerPalette.accent },
  typeChipText: { fontSize: 12, fontWeight: "700", color: "#424242" },
  typeChipTextOn: { color: "#FFF" },
  input: { minHeight: 42, borderRadius: 10, backgroundColor: "#F5F5F5", paddingHorizontal: 12, fontSize: 13, color: "#212121" },
  amountRow: { flexDirection: "row", gap: 8 },
  addBtn: { paddingHorizontal: 16, minHeight: 42, borderRadius: 10, backgroundColor: partnerPalette.accent, alignItems: "center", justifyContent: "center" },
  addBtnDisabled: { opacity: 0.4 },
  addBtnText: { fontSize: 13, fontWeight: "700", color: "#FFF" },
  secondaryBtn: { minHeight: 46, borderRadius: 12, backgroundColor: "#F5F5F5", alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  secondaryBtnText: { textAlign: "center", fontSize: 13, fontWeight: "700", color: "#212121" },
  cancelBtn: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: "rgba(217,45,32,0.4)", alignItems: "center", justifyContent: "center" },
  cancelBtnText: { fontSize: 13, fontWeight: "700", color: "#B42318" },
  breakCard: { backgroundColor: "#FFF", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#E0E0E0", gap: 6 },
  breakTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
  breakHint: { fontSize: 12, color: "#5F6B7A" },
  group: { borderWidth: 1, borderColor: "#E0E0E0", borderRadius: 12, overflow: "hidden", marginTop: 6 },
  groupHeader: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F5F5F5", paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#E0E0E0" },
  groupTitle: { flex: 1, fontSize: 13, fontWeight: "700", color: "#212121" },
  groupSubtotal: { fontSize: 13, fontWeight: "700", color: "#212121" },
  lineRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#FFF", borderTopWidth: 1, borderTopColor: "#F0F0F0" },
  lineUnchecked: { opacity: 0.5 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: "#9E9E9E", alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: partnerPalette.accent, borderColor: partnerPalette.accent },
  lineName: { flex: 1, fontSize: 13, color: "#212121" },
  linePrice: { fontSize: 13, fontWeight: "700", color: "#212121" },
  linePriceDiscount: { color: "#2E7D32" },
  totalBox: { flexWrap: 'wrap', gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, padding: 14, marginTop: 8 },
  totalLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
  totalAmount: { fontSize: 24, fontWeight: "800", color: partnerPalette.accent },
  commissionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingTop: 8 },
  commissionLabel: { fontSize: 12, color: "#9E9E9E" },
  commissionAmount: { fontSize: 13, fontWeight: "600", color: "#F59E0B" },
  errorBox: { backgroundColor: "#FFEBEE", borderRadius: 10, padding: 12 },
  errorText: { fontSize: 13, color: "#C62828" },
  sendBtn: { height: 56, backgroundColor: partnerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16, shadowColor: partnerPalette.accent, shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  sendBtnLoading: { backgroundColor: "#60A5FA" },
  sendBtnText: { fontSize: 13, fontWeight: "700", color: "#FFF", flexShrink: 1, textAlign: "center" },
  approvedBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(46,125,50,0.1)", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "rgba(46,125,50,0.3)" },
  approvedText: { flex: 1, fontSize: 13, color: "#2E7D32", fontWeight: "600" },
  waitingBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F5F5F5", borderRadius: 12, padding: 12 },
  waitingText: { flex: 1, fontSize: 13, color: "#424242" },
  completeBtn: { minHeight: 56, padding: 12, backgroundColor: "#2E7D32", borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: "#2E7D32", shadowOpacity: 0.3, shadowRadius: 8, elevation: 4 },
  completeBtnDisabled: { backgroundColor: "#BDBDBD", shadowOpacity: 0, elevation: 0 },
  completeBtnText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontWeight: "700", color: "#FFF" },
});
