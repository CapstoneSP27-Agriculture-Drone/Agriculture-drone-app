/**
 * PhoneScreen: step 1 of sign-in (phone number). One screen for both journeys: customers are orange, partners blue.
 *
 * Layout and motion live in `src/ui/auth/*` so the OTP step and the role screens look and move the same:
 *  - AuthShell: role-coloured hero with the logo + white sheet, keyboard handling, status bar, Android fade-in;
 *  - FieldMessage: hint / error next to the field (an error is never only a toast);
 *  - PrimaryButton: grey until the number is valid, then fades to the role colour;
 *  - TrustRow: the three promises of the product under the form.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { TextInputInstance } from 'react-native';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
    Easing,
    ReduceMotion,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import Toast from 'react-native-toast-message';

import { ApiError } from '../../api/client';
import { AuthNeutralColors, AuthPalettes } from '../../constants/theme';
import { EntryDestination, useAuth } from '../../stores/AuthContext';
import { Reveal } from '../../ui/auth/Reveal';
import { Tap } from '../../ui/Tap';
import { UI } from '../../ui/tokens';
import { AuthShell } from '../../ui/auth/AuthShell';
import { FieldMessage } from '../../ui/auth/FieldMessage';
import { PrimaryButton } from '../../ui/auth/PrimaryButton';
import { TrustRow, type TrustItem } from '../../ui/auth/TrustRow';

const CUSTOMER_LOGO = require('../../../assets/logo/logo-customer-transparent.png');
const PARTNER_LOGO = require('../../../assets/logo/logo-partner-transparent.png');

type PartnerType = 'individual' | 'shop';

const CUSTOMER_TRUST: readonly TrustItem[] = [
    { icon: 'shield-checkmark-outline', label: 'Thợ đã xác minh' },
    { icon: 'receipt-outline', label: 'Báo giá trước khi sửa' },
    { icon: 'flash-outline', label: 'Ghép thợ nhanh' },
];
const PARTNER_TRUST: readonly TrustItem[] = [
    { icon: 'navigate-outline', label: 'Đơn gần vị trí bạn' },
    { icon: 'checkmark-done-outline', label: 'Khách duyệt giá trước' },
    { icon: 'cash-outline', label: 'Thu tiền mặt tại chỗ' },
];

export default function PhoneScreen() {
    const { dest } = useLocalSearchParams<{ dest?: EntryDestination }>();
    const resolvedDest: EntryDestination = dest ?? 'customer';

    const { handlePhoneSubmit, setPendingOtp } = useAuth();
    const inputRef = useRef<TextInputInstance>(null);

    const [phone, setPhone] = useState('');
    const [sending, setSending] = useState(false);
    // Khởi tạo true vì TextInput bên dưới bật sẵn autoFocus
    const [isFocused, setIsFocused] = useState(true);
    const [touched, setTouched] = useState(false);

    const isPartner = resolvedDest !== 'customer';
    const initialPartnerType: PartnerType =
        resolvedDest === 'shop' || resolvedDest === 'staff' ? 'shop' : 'individual';
    const [partnerType, setPartnerType] = useState<PartnerType>(initialPartnerType);

    // The field already shows +84, so both 0933… and 933… are accepted; the BE wants 10 digits starting 0[3-9].
    const localPhone = toLocalPhone(phone);
    const isValid = /^0[3-9]\d{8}$/.test(localPhone);
    const showError = touched && phone.length > 0 && !isValid;

    const palette = isPartner ? AuthPalettes.partner : AuthPalettes.customer;
    const title = isPartner ? 'Đăng nhập đối tác' : 'Đăng nhập khách hàng';
    const subtitle = isPartner
        ? 'Nhận đơn cứu hộ gần bạn ngay trên Fix&Go.'
        : 'Xe gặp sự cố? Gọi thợ cứu hộ gần bạn ngay.';

    // FIX: Nhãn nổi bay lên ngay khi ô đang được focus HOẶC đã có chữ, tránh đè lên con trỏ
    const labelActive = isFocused || phone.length > 0;
    const labelProgress = useSharedValue(labelActive ? 1 : 0);
    useEffect(() => {
        labelProgress.set(
            withTiming(labelActive ? 1 : 0, {
                duration: 180,
                easing: Easing.bezier(0.23, 1, 0.32, 1),
                reduceMotion: ReduceMotion.System,
            }),
        );
    }, [labelActive, labelProgress]);

    const floatingLabelStyle = useAnimatedStyle(() => {
        const progress = labelProgress.get();
        return {
            top: interpolate(progress, [0, 1], [22, 8]),
            transform: [{ scale: interpolate(progress, [0, 1], [1, 0.75]) }],
        };
    });

    const handleChangeText = (text: string) => setPhone(text.replace(/\D/g, '').slice(0, 11));

    const handleSubmit = async () => {
        if (!isValid || sending) return;
        const nextDest: EntryDestination =
            resolvedDest === 'register'
                ? 'register'
                : !isPartner
                    ? 'customer'
                    : partnerType === 'shop'
                        ? 'shop'
                        : 'mechanic';
        setSending(true);
        try {
            const result = await handlePhoneSubmit(localPhone);
            setPendingOtp(result);
            if (result.devCode) {
                Toast.show({ type: 'info', text1: 'Dev mode', text2: `Mã OTP: ${result.devCode}`, visibilityTime: 8000 });
            }
            router.push({ pathname: '/(auth)/otp', params: { phone: localPhone, dest: nextDest } });
        } catch (e) {
            const msg = e instanceof ApiError ? e.message : 'Không gửi được mã OTP.';
            Toast.show({ type: 'error', text1: 'Lỗi', text2: msg });
        } finally {
            setSending(false);
        }
    };

    const handleSwitchRole = () => {
        router.replace({ pathname: '/(auth)/phone', params: { dest: isPartner ? 'customer' : 'mechanic' } });
    };

    const borderColor = showError ? UI.color.dangerText : isFocused ? palette.cta : palette.border;

    return (
        <AuthShell palette={palette} logo={isPartner ? PARTNER_LOGO : CUSTOMER_LOGO} fadeIn>
            <Reveal>
                <View style={[styles.roleChip, { backgroundColor: palette.soft }]}>
                    <Ionicons
                        name={isPartner ? 'construct' : 'person'}
                        size={UI.icon.sm}
                        color={palette.ink}
                        accessible={false}
                    />
                    <Text style={[styles.roleChipText, { color: palette.ink }]} maxFontSizeMultiplier={1.3}>
                        {isPartner ? 'Đối tác Fix&Go' : 'Khách hàng'}
                    </Text>
                </View>
                <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
                    {title}
                </Text>
                <Text style={styles.subtitle} maxFontSizeMultiplier={1.4}>
                    {subtitle}
                </Text>
            </Reveal>

            {isPartner ? (
                <View style={styles.partnerPicker} accessibilityRole="radiogroup">
                    <Text style={styles.partnerPickerLabel} maxFontSizeMultiplier={1.3}>
                        Bạn đăng nhập với tư cách
                    </Text>
                    <View style={[styles.partnerOptions, { backgroundColor: palette.soft }]}>
                        {(
                            [
                                { type: 'individual', label: 'Thợ cá nhân', icon: 'construct-outline' },
                                { type: 'shop', label: 'Tiệm sửa xe', icon: 'storefront-outline' },
                            ] as const
                        ).map((opt) => {
                            const selected = partnerType === opt.type;
                            return (
                                <Tap
                                    key={opt.type}
                                    style={[styles.partnerOption, selected && [styles.partnerOptionSelected, { borderColor: palette.cta }]]}
                                    onPress={() => setPartnerType(opt.type)}
                                    pressScale={0.98}
                                    accessibilityRole="radio"
                                    accessibilityLabel={opt.label}
                                    accessibilityState={{ selected }}
                                >
                                    <Ionicons
                                        name={opt.icon}
                                        size={UI.icon.lg - 2}
                                        color={selected ? palette.ink : UI.color.textMuted}
                                        accessible={false}
                                    />
                                    <Text
                                        style={[styles.partnerOptionText, selected && { color: palette.ink }]}
                                        maxFontSizeMultiplier={1.3}
                                    >
                                        {opt.label}
                                    </Text>
                                </Tap>
                            );
                        })}
                    </View>
                </View>
            ) : null}

            <View style={styles.form}>
                <View style={[styles.inputWrapper, { borderColor, borderWidth: isFocused || showError ? 2 : 1.5 }]}>
                    <View style={styles.prefixWrap}>
                        <Text style={styles.prefix} maxFontSizeMultiplier={1.15}>
                            +84
                        </Text>
                    </View>

                    <View style={styles.inputField}>
                        <Animated.Text
                            pointerEvents="none"
                            allowFontScaling={false}
                            numberOfLines={1}
                            style={[
                                styles.floatingLabel,
                                { color: showError ? UI.color.dangerText : isFocused ? palette.ink : UI.color.textMuted },
                                floatingLabelStyle,
                            ]}
                        >
                            Số điện thoại
                        </Animated.Text>
                        <TextInput
                            ref={inputRef}
                            style={styles.textInput}
                            keyboardType="phone-pad"
                            value={phone}
                            onChangeText={handleChangeText}
                            onFocus={() => setIsFocused(true)}
                            onBlur={() => {
                                setIsFocused(false);
                                setTouched(true);
                            }}
                            maxLength={11}
                            autoFocus
                            maxFontSizeMultiplier={1.15}
                            returnKeyType="done"
                            onSubmitEditing={handleSubmit}
                            textContentType="telephoneNumber"
                            autoComplete="tel"
                            selectionColor={palette.cta}
                            cursorColor={palette.cta}
                            accessibilityLabel="Số điện thoại"
                            accessibilityHint="Nhập 10 số, ô đã có sẵn đầu số +84"
                        />
                    </View>

                    {isValid ? (
                        <Ionicons name="checkmark-circle" size={UI.icon.lg} color={UI.color.success} accessible={false} />
                    ) : null}
                    {phone.length > 0 ? (
                        <Tap
                            style={styles.clearBtn}
                            onPress={() => {
                                setPhone('');
                                inputRef.current?.focus();
                            }}
                            accessibilityLabel="Xóa số điện thoại"
                            pressScale={0.9}
                        >
                            <Ionicons name="close-circle" size={UI.icon.lg} color={UI.color.textSubtle} accessible={false} />
                        </Tap>
                    ) : (
                        <View style={styles.clearSpacer} />
                    )}
                </View>

                {showError ? (
                    <FieldMessage kind="error">Số điện thoại gồm 10 chữ số, ví dụ 0933 000 170.</FieldMessage>
                ) : (
                    <FieldMessage>Mã xác thực sẽ được gửi qua SMS hoặc Zalo.</FieldMessage>
                )}

                <PrimaryButton
                    label="Tiếp tục"
                    loadingLabel="Đang gửi mã…"
                    palette={palette}
                    enabled={isValid}
                    loading={sending}
                    onPress={handleSubmit}
                />
            </View>

            <View style={styles.switchRoleRow}>
                <Text style={styles.switchRoleLabel} maxFontSizeMultiplier={1.3}>
                    {isPartner ? 'Bạn là khách hàng?' : 'Bạn là thợ hoặc đối tác?'}
                </Text>
                <Tap onPress={handleSwitchRole} accessibilityRole="link" style={styles.switchRoleTap}>
                    <Text style={[styles.switchRoleLink, { color: palette.ink }]} maxFontSizeMultiplier={1.3}>
                        {isPartner ? 'Đăng nhập khách hàng' : 'Đăng nhập đối tác'}
                    </Text>
                </Tap>
            </View>

            <Reveal index={1} style={styles.footer}>
                <TrustRow items={isPartner ? PARTNER_TRUST : CUSTOMER_TRUST} palette={palette} />
                <Text style={styles.terms} maxFontSizeMultiplier={1.3}>
                    Bằng cách tiếp tục, bạn đồng ý với điều khoản sử dụng của Fix&Go.
                </Text>
            </Reveal>
        </AuthShell>
    );
}

const styles = StyleSheet.create({
    roleChip: {
        alignItems: 'center',
        alignSelf: 'center',
        borderRadius: UI.radius.pill,
        flexDirection: 'row',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 6,
    },
    roleChipText: { fontSize: 13, fontWeight: '700' },
    title: {
        alignSelf: 'center',
        color: UI.color.text,
        fontSize: 26,
        fontWeight: '800',
        letterSpacing: 0.1,
        marginTop: 14,
        textAlign: 'center',
    },
    subtitle: {
        alignSelf: 'center',
        color: UI.color.textMuted,
        fontSize: 15,
        lineHeight: 21,
        marginTop: 8,
        maxWidth: 340,
        textAlign: 'center',
    },

    partnerPicker: { gap: 10, marginTop: 24 },
    partnerPickerLabel: { color: UI.color.text, fontSize: 14, fontWeight: '700', textAlign: 'center' },
    partnerOptions: { borderCurve: 'continuous', borderRadius: 18, flexDirection: 'row', gap: 6, padding: 4 },
    partnerOption: {
        alignItems: 'center',
        borderColor: 'transparent',
        borderCurve: 'continuous',
        borderRadius: 14,
        borderWidth: 1.5,
        flex: 1,
        flexDirection: 'row',
        gap: 8,
        justifyContent: 'center',
        minHeight: 56,
        paddingHorizontal: 8,
    },
    partnerOptionSelected: { backgroundColor: '#FFFFFF' },
    partnerOptionText: { color: UI.color.textMuted, flexShrink: 1, fontSize: 14, fontWeight: '700', textAlign: 'center' },

    form: { gap: 12, marginTop: 24 },
    inputWrapper: {
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderCurve: 'continuous',
        borderRadius: UI.radius.lg,
        flexDirection: 'row',
        minHeight: 68,
        overflow: 'hidden',
    },
    prefixWrap: {
        borderRightColor: AuthNeutralColors.outline,
        borderRightWidth: 1,
        height: 38,
        justifyContent: 'center',
        paddingHorizontal: 16,
    },
    prefix: { color: UI.color.text, fontSize: 16, fontWeight: '700' },
    inputField: {
        flex: 1,
        height: 68,
        justifyContent: 'center',
        position: 'relative',
    },
    floatingLabel: {
        fontSize: 16,
        fontWeight: '500',
        left: 16,
        lineHeight: 20,
        position: 'absolute',
        transformOrigin: 'left top',
        zIndex: 1,
        ...(Platform.OS === 'android' ? { includeFontPadding: false } : {}),
    },
    textInput: {
        backgroundColor: 'transparent',
        borderWidth: 0,
        color: UI.color.text,
        flex: 1,
        fontSize: 18,
        fontWeight: '600',
        fontVariant: ['tabular-nums'],
        height: '100%',
        letterSpacing: 0.4,
        outlineColor: 'transparent',
        outlineStyle: 'solid',
        outlineWidth: 0,
        paddingHorizontal: 16,
        paddingTop: 22,
        paddingBottom: 6,
        ...(Platform.OS === 'android'
            ? {
                includeFontPadding: false,
                textAlignVertical: 'center',
            }
            : {}),
    },
    clearBtn: { alignItems: 'center', height: 44, justifyContent: 'center', marginRight: 4, width: 44 },
    clearSpacer: { width: 12 },

    switchRoleRow: {
        alignItems: 'center',
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        justifyContent: 'center',
        marginTop: 22,
    },
    switchRoleLabel: { color: UI.color.textMuted, fontSize: 14 },
    switchRoleTap: { paddingVertical: 6 },
    switchRoleLink: { fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },

    footer: { gap: 18, marginTop: 'auto', paddingTop: 28 },
    terms: { color: UI.color.textSubtle, fontSize: 12, lineHeight: 17, paddingBottom: 4, textAlign: 'center' },
});

/** "933000170" | "0933000170" | "84933000170" -> "0933000170" (digits only). */
function toLocalPhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('84') && digits.length === 11) return `0${digits.slice(2)}`;
    return digits.startsWith('0') ? digits : `0${digits}`;
}