/**
 * CustomerQuoteReviewScreen — Native
 * Khách duyệt / từ chối báo giá thật của thợ (đơn ở WAITING_FOR_APPROVAL hoặc ADDITIONAL_QUOTE).
 */
import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "../../stores/AuthContext";
import { approveQuote, declineQuote, getOrder } from "../../api/orders";
import { formatVND } from "../../domain/money";
import { AuthPalettes } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/use-responsive-layout";

const customerPalette = AuthPalettes.customer;

const ITEM_TYPE_LABEL: Record<string, string> = {
    LABOR: "Tiền công",
    PART: "Linh kiện / vật tư",
    SURCHARGE: "Phụ phí",
    DISCOUNT: "Giảm giá",
    SUPPORT: "Hỗ trợ (dắt / kéo / gửi xe)",
    TRAVEL: "Phí di chuyển",
};

export default function QuoteReviewScreen() {
    const layout = useResponsiveLayout();
    const { currentOrder: live, setCurrentOrder } = useAuth();

    // ✅ FIX: Snapshot quote/orderId tại mount bằng useState — không mutation trong render.
    // frozenOrderId được cập nhật khi đơn mới tới (Expo Router tái dùng component).
    // frozenQuote chỉ được cập nhật khi KHÔNG đang submit → chặn Polling cướp giá trị giữa chừng.
    const [frozenQuote, setFrozenQuote] = useState(() => live?.quote ?? null);
    const [frozenOrderId, setFrozenOrderId] = useState(() => live?.id ?? "");

    const [submitting, setSubmitting] = useState<"accept" | "decline" | null>(null);
    const [accepted, setAccepted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const isBusy = submitting !== null || accepted;

    // ✅ FIX: Chống Stale State khi Expo Router tái dùng component cho đơn hàng mới hoặc báo giá bổ sung (revision mới).
    const prevKeyRef = useRef<string>(`${live?.id ?? ""}:${live?.quote?.id ?? ""}`);
    useEffect(() => {
        const nextKey = `${live?.id ?? ""}:${live?.quote?.id ?? ""}`;
        if (nextKey !== prevKeyRef.current) {
            prevKeyRef.current = nextKey;
            setSubmitting(null);
            setAccepted(false);
            setError(null);
            setFrozenOrderId(live?.id ?? "");
            setFrozenQuote(live?.quote ?? null);
        }
    }, [live?.id, live?.quote]);

    // Cập nhật frozenQuote từ Polling, CHỈ KHI không đang submit
    useEffect(() => {
        if (isBusy) return;
        if (live?.quote) setFrozenQuote(live.quote);
    }, [live?.quote, isBusy]);

    const quote = frozenQuote;
    const mechanicName = live?.partner?.fullName ?? "Thợ Fix&Go";

    // Vào màn khi chưa có báo giá trong bộ nhớ: tải lại đơn đầy đủ
    useEffect(() => {
        if (!live?.id || frozenQuote) return;
        getOrder(live.id).then(setCurrentOrder).catch(() => {});
    }, [live?.id, frozenQuote, setCurrentOrder]);

    if (!live || !quote) {
        return (
            <SafeAreaView style={[s.safe, { alignItems: "center", justifyContent: "center" }]}>
                <ActivityIndicator size="large" color={customerPalette.accent} />
            </SafeAreaView>
        );
    }

    const extractErrorMessage = (e: any, fallback: string) => {
        if (typeof e === "string") return e;
        if (e?.response?.data?.message) return e.response.data.message;
        if (e?.message) return e.message;
        return fallback;
    };

    const handleAccept = async () => {
        // ✅ FIX: Dùng frozenOrderId/frozenQuote (stable snapshot) thay vì live.id/live.quote
        // → tránh stale closure khi Polling cập nhật live giữa các lần render
        if (isBusy || !frozenOrderId || !quote) return;
        setSubmitting("accept");
        setError(null);

        try {
            await approveQuote(frozenOrderId, quote.id);
            setAccepted(true);

            // Tải lại đơn hàng mới nhất (không để lỗi của getOrder chặn việc chuyển trang)
            try {
                const updatedOrder = await getOrder(frozenOrderId);
                if (updatedOrder) setCurrentOrder(updatedOrder);
            } catch (fetchErr) {
                console.warn("Lỗi tải lại đơn sau khi duyệt giá:", fetchErr);
            }

            // Chuyển thẳng sang màn hình theo dõi sửa chữa
            router.replace("/(customer)/tracking");
        } catch (e: any) {
            const msg = extractErrorMessage(e, "Không duyệt được báo giá. Vui lòng thử lại.");
            setError(msg);
            Alert.alert("Lỗi xác nhận", msg);
        } finally {
            setSubmitting(null);
        }
    };

    const handleDecline = () => {
        // ✅ FIX: Dùng frozenOrderId/frozenQuote (stable snapshot) thay vì live.id/live.quote
        if (isBusy || !frozenOrderId || !quote) return;

        Alert.alert(
            "Từ chối báo giá?",
            `Bạn sẽ chỉ thanh toán ${formatVND(quote.callOutFeeAmount ?? 0)} chi phí kiểm tra và di chuyển.`,
            [
                { text: "Giữ lại", style: "cancel" },
                {
                    text: "Từ chối",
                    style: "destructive",
                    onPress: async () => {
                        setSubmitting("decline");
                        setError(null);
                        try {
                            await declineQuote(frozenOrderId, quote.id, "Khách từ chối báo giá");
                            setCurrentOrder(null);
                            router.replace("/(customer)");
                        } catch (e: any) {
                            const msg = extractErrorMessage(e, "Không từ chối được báo giá.");
                            setError(msg);
                            Alert.alert("Lỗi", msg);
                        } finally {
                            setSubmitting(null);
                        }
                    },
                },
            ]
        );
    };

    const safeItems = Array.isArray(quote.items) ? quote.items : [];
    const lines = [
        {
            key: "callout",
            name: "Phí gọi thợ (đã xác nhận)",
            sub: "Điều phối & di chuyển tận nơi",
            amount: quote.callOutFeeAmount ?? 0,
            isDiscount: false,
        },
        ...safeItems.map((it, idx) => ({
            key: it?.id ?? `item-${idx}`,
            name: it?.description ?? "Hạng mục sửa chữa",
            sub: ITEM_TYPE_LABEL[it?.itemType] ?? it?.itemType ?? "Khác",
            amount: it?.lineAmount ?? 0,
            isDiscount: it?.itemType === "DISCOUNT",
        })),
    ];


    return (
        <SafeAreaView key={`${live.id}-${quote.id}`} style={s.safe}>
            <ScrollView
                contentContainerStyle={[s.scroll, layout.paddedContentStyle]}
                contentInsetAdjustmentBehavior="never"
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                <View style={[s.chipRow, { justifyContent: "space-between", alignItems: "center" }]}>
                    <TouchableOpacity
                        onPress={() => router.replace("/(customer)")}
                        style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: "#FFF", borderWidth: 1, borderColor: "#E2E8F0" }}
                        accessibilityRole="button"
                        accessibilityLabel="Về trang chủ"
                    >
                        <Ionicons name="chevron-back" size={16} color="#334155" />
                        <Text style={{ fontSize: 12, fontWeight: "800", color: "#334155" }}>Trang chủ</Text>
                    </TouchableOpacity>
                    <View style={s.chip}>
                        <View style={s.chipDot} />
                        <Text style={s.chipText}>
                            {quote.quoteType === "ADDITIONAL" ? "Báo giá bổ sung" : "Thợ đã kiểm tra xe"}
                        </Text>
                    </View>
                </View>
                <Text style={s.title}>Báo giá minh bạch</Text>
                <Text style={s.subtitle}>Xác nhận bảng kê trước khi thợ sửa chữa.</Text>

                {/* Mechanic */}
                <View style={s.card}>
                    <View style={s.mechRow}>
                        <View style={s.avatar}>
                            <Text style={s.avatarText}>{(mechanicName.trim().charAt(0) || "T").toUpperCase()}</Text>
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                            <Text style={s.mechName}>{mechanicName}</Text>
                            <Text style={s.lineSub}>Thợ cứu hộ Fix&Go</Text>
                        </View>
                    </View>
                </View>

                {/* Breakdown */}
                <View style={s.card}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between", paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "#E0E0E0", marginBottom: 12 }}>
                        <Text style={s.breakdownTitle}>Bảng kê chi tiết</Text>
                        <Text style={s.orderCode}>{live.orderCode}</Text>
                    </View>
                    {lines.map((item, i) => (
                        <View key={item.key} style={[s.lineRow, item.isDiscount && s.lineDiscount]}>
                            <View style={s.lineLeft}>
                                <View style={s.lineNum}>
                                    <Text style={s.lineNumText}>{i + 1}</Text>
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={s.lineName}>{item.name}</Text>
                                    <Text style={s.lineSub}>{item.sub}</Text>
                                </View>
                            </View>
                            <Text style={[s.lineAmount, item.isDiscount && s.lineAmountDiscount]}>
                                {item.isDiscount ? "-" : ""}{formatVND(item.amount)}
                            </Text>
                        </View>
                    ))}

                    <View style={s.totalBox}>
                        <Text style={s.totalLabel}>Tổng thanh toán</Text>
                        <Text style={s.totalAmount}>{formatVND(quote.totalAmount ?? 0)}</Text>
                    </View>
                </View>

                <View style={s.warrantyCard}>
                    <View style={s.warrantyIcon}>
                        <Ionicons name="shield-checkmark" size={22} color="#2E7D32" />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={s.warrantyTitle}>Cam kết minh bạch giá</Text>
                        <Text style={s.warrantyBody}>
                            Chỉ thanh toán đúng <Text style={{ fontWeight: "700", color: "#212121" }}>{formatVND(quote.totalAmount ?? 0)}</Text> sau khi xe sửa xong.
                            Mọi hạng mục phát sinh thêm đều cần bạn đồng ý bằng một báo giá mới.
                        </Text>
                    </View>
                </View>

                {/* Actions */}
                {error && <Text style={s.errorText}>{error}</Text>}
                <View style={[s.actionsRow, layout.isCompact && { flexDirection: "column" }]}>
                    <TouchableOpacity
                        style={[s.declineBtn, layout.isCompact && { width: "100%" }, isBusy && { opacity: 0.6 }]}
                        onPress={handleDecline}
                        disabled={isBusy}
                        activeOpacity={0.7}
                    >
                        {submitting === "decline" ? (
                            <ActivityIndicator color="#212121" />
                        ) : (
                            <>
                                <Text style={s.declineBtnTitle}>Từ chối</Text>
                                <Text style={s.declineBtnSub}>Phí: {formatVND(quote.callOutFeeAmount ?? 0)}</Text>
                            </>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[s.acceptBtn, (submitting === "accept" || accepted) && s.acceptBtnDone]}
                        onPress={handleAccept}
                        disabled={isBusy}
                        activeOpacity={0.85}
                    >
                        {submitting === "accept" ? (
                            <ActivityIndicator color="#FFF" />
                        ) : accepted ? (
                            <>
                                <Ionicons name="checkmark-circle" size={20} color="#FFF" />
                                <Text style={s.acceptBtnText}>Đã xác nhận</Text>
                            </>
                        ) : (
                            <>
                                <Ionicons name="checkmark-circle" size={20} color="#FFF" />
                                <Text style={s.acceptBtnText}>ĐỒNG Ý ({formatVND(quote.totalAmount ?? 0)})</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const s = StyleSheet.create({
    safe: { flex: 1, backgroundColor: "#FFF7ED" },
    scroll: { padding: 16, gap: 14 },
    chipRow: { flexWrap: "wrap", gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    chip: { maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(46,125,50,0.1)", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
    chipDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#2E7D32" },
    chipText: { flexShrink: 1, fontSize: 12, color: "#2E7D32", fontWeight: "700", textTransform: "uppercase" },
    title: { fontSize: 26, fontWeight: "800", color: "#212121" },
    subtitle: { fontSize: 13, color: "#5F6B7A", lineHeight: 20, marginTop: -8 },
    card: { backgroundColor: "#FFF", borderRadius: 16, padding: 14, gap: 10, shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, elevation: 2, borderWidth: 1, borderColor: "#E0E0E0" },
    mechRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: customerPalette.soft, alignItems: "center", justifyContent: "center" },
    avatarText: { fontSize: 22, fontWeight: "800", color: customerPalette.accent },
    mechName: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: "#212121" },
    breakdownTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
    orderCode: { fontSize: 12, color: "#5F6B7A", fontFamily: "monospace", fontWeight: "700", backgroundColor: "#F5F5F5", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    lineRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 10 },
    lineDiscount: { backgroundColor: "#F5F5F5", borderRadius: 10, padding: 8 },
    lineLeft: { flexDirection: "row", alignItems: "flex-start", gap: 8, flex: 1 },
    lineNum: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#E0E0E0", alignItems: "center", justifyContent: "center", marginTop: 2 },
    lineNumText: { fontSize: 12, fontWeight: "700", color: "#5F6B7A" },
    lineName: { fontSize: 13, color: "#212121", fontWeight: "500" },
    lineSub: { fontSize: 12, color: "#5F6B7A" },
    lineAmount: { flexShrink: 1, maxWidth: "40%", textAlign: "right", fontSize: 14, fontWeight: "700", color: "#212121" },
    lineAmountDiscount: { color: "#2E7D32" },
    totalBox: { flexWrap: "wrap", gap: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, padding: 14 },
    totalLabel: { fontSize: 12, color: "#5F6B7A", fontWeight: "700", textTransform: "uppercase" },
    totalAmount: { fontSize: 26, fontWeight: "800", color: customerPalette.accent },
    warrantyCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "rgba(46,125,50,0.05)", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "rgba(46,125,50,0.2)" },
    warrantyIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(46,125,50,0.15)", alignItems: "center", justifyContent: "center" },
    warrantyTitle: { fontSize: 14, fontWeight: "700", color: "#2E7D32", marginBottom: 4 },
    warrantyBody: { fontSize: 12, color: "#424242", lineHeight: 18 },
    errorText: { fontSize: 13, color: "#C62828", textAlign: "center", fontWeight: "600" },
    actionsRow: { flexDirection: "row", gap: 10 },
    declineBtn: { width: "32%", minHeight: 56, padding: 10, backgroundColor: "#F5F5F5", borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 2 },
    declineBtnTitle: { fontSize: 14, fontWeight: "700", color: "#212121" },
    declineBtnSub: { fontSize: 12, color: "#5F6B7A" },
    acceptBtn: { flex: 1, minHeight: 56, padding: 12, backgroundColor: customerPalette.accent, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, shadowColor: customerPalette.accent, shadowOpacity: 0.35, shadowRadius: 10, elevation: 5 },
    acceptBtnDone: { backgroundColor: "#2E7D32" },
    acceptBtnText: { flexShrink: 1, textAlign: "center", fontSize: 15, fontWeight: "700", color: "#FFF" },
});