import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { inviteStaff, listStaff, Staff } from '../api/partner';
import { cancelShopInvitation, Invitation, listShopInvitations, removeShopStaff } from '../api/invitations';
import { AuthPalettes } from '../constants/theme';

const palette = AuthPalettes.partner;

const status = (s: Staff): { label: string; color: string; bg: string } =>
  s.verificationStatus === 'REJECTED'
    ? { label: 'Hồ sơ bị từ chối', color: '#B42318', bg: '#FEF3F2' }
    : s.verificationStatus !== 'APPROVED'
      ? { label: 'Chờ duyệt hồ sơ', color: '#B54708', bg: '#FFFAEB' }
      : s.availability === 'OFFLINE'
        ? { label: 'Đang nghỉ', color: '#667085', bg: '#F2F4F7' }
        : { label: s.availability === 'BUSY' ? 'Đang bận' : 'Đang trực', color: '#067647', bg: '#ECFDF3' };

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });

/** Thợ trong tiệm + lời mời đang chờ + form mời. Chủ tiệm chỉ MỜI; tài khoản của thợ chỉ đổi khi họ đồng ý. */
export function ShopStaffSection({ approved }: { approved: boolean }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    listStaff().then(setStaff).catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'Không tải được danh sách thợ.'));
    listShopInvitations().then((l) => setInvites(l.filter((i) => i.status === 'PENDING'))).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const invite = async () => {
    if (!name.trim()) return setFormError('Nhập tên thợ trước.');
    if (phone.replace(/\D/g, '').length < 9) return setFormError('Số điện thoại chưa hợp lệ.');
    setBusy('invite');
    try {
      await inviteStaff(phone, name.trim());
      Toast.show({ type: 'success', text1: `Đã gửi lời mời cho ${name.trim()}`, text2: 'Thợ mở Fix&Go và bấm Tham gia.' });
      setName(''); setPhone(''); setFormError(null); setAdding(false);
      load();
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : 'Không gửi được lời mời.');
    } finally {
      setBusy(null);
    }
  };

  const remove = (s: Staff) =>
    Alert.alert(`Gỡ ${s.fullName ?? s.phone ?? 'thợ này'} khỏi tiệm?`, 'Họ vẫn giữ tài khoản và có thể làm việc độc lập.', [
      { text: 'Giữ lại', style: 'cancel' },
      {
        text: 'Gỡ khỏi tiệm', style: 'destructive', onPress: async () => {
          setBusy(s.userId);
          try { await removeShopStaff(s.userId); setStaff((l) => l.filter((x) => x.userId !== s.userId)); }
          catch (e: unknown) { Toast.show({ type: 'error', text1: 'Không gỡ được thợ', text2: e instanceof Error ? e.message : undefined }); }
          finally { setBusy(null); }
        },
      },
    ]);

  const cancel = async (i: Invitation) => {
    setBusy(i.id);
    try { await cancelShopInvitation(i.id); setInvites((l) => l.filter((x) => x.id !== i.id)); }
    catch (e: unknown) { Toast.show({ type: 'error', text1: 'Không hủy được lời mời', text2: e instanceof Error ? e.message : undefined }); }
    finally { setBusy(null); }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Thợ trong tiệm ({staff.length})</Text>
      {!approved && <Text style={styles.notice}>Tiệm đang chờ Fix&Go duyệt hồ sơ. Sau khi được duyệt bạn mới mời được thợ.</Text>}
      {!!loadError && <Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>}
      {staff.length === 0 && !loadError && <Text style={styles.empty}>Chưa có thợ nào trong tiệm. Gửi lời mời để thợ tham gia.</Text>}

      {staff.map((s) => {
        const st = status(s);
        const label = s.fullName ?? s.phone ?? 'Thợ';
        return (
          <View key={s.userId} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{label}</Text>
              <Text style={styles.sub} numberOfLines={1}>{s.phone ?? ''}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: st.bg }]}><Text style={[styles.badgeText, { color: st.color }]}>{st.label}</Text></View>
            <Pressable onPress={() => remove(s)} disabled={busy === s.userId} accessibilityRole="button" accessibilityLabel={`Gỡ ${label} khỏi tiệm`} style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
              <Ionicons name="person-remove-outline" size={20} color="#667085" />
            </Pressable>
          </View>
        );
      })}

      {invites.length > 0 && <Text style={[styles.title, { marginTop: 6 }]}>Lời mời đang chờ ({invites.length})</Text>}
      {invites.map((i) => (
        <View key={i.id} style={[styles.row, styles.rowDashed]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{i.inviteeName}</Text>
            <Text style={styles.sub} numberOfLines={1}>{i.inviteePhone} · hết hạn {dayMonth(i.expiresAt)}</Text>
          </View>
          <Pressable onPress={() => void cancel(i)} disabled={busy === i.id} accessibilityRole="button" style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
            <Text style={styles.ghostText}>Hủy lời mời</Text>
          </Pressable>
        </View>
      ))}

      {!adding ? (
        <Pressable onPress={() => setAdding(true)} disabled={!approved} accessibilityRole="button" style={({ pressed }) => [styles.addBtn, !approved && { opacity: 0.4 }, pressed && styles.pressed]}>
          <Ionicons name="person-add-outline" size={20} color={palette.accent} /><Text style={styles.addText}>Mời thợ vào tiệm</Text>
        </Pressable>
      ) : (
        <View style={styles.form}>
          <Text style={styles.fieldLabel}>Tên thợ</Text>
          <TextInput value={name} onChangeText={setName} style={styles.input} autoCapitalize="words" />
          <Text style={styles.fieldLabel}>Số điện thoại của thợ</Text>
          <TextInput value={phone} onChangeText={setPhone} style={styles.input} keyboardType="phone-pad" placeholder="090 123 4567" placeholderTextColor="#98A2B3" />
          {!!formError && <Text accessibilityRole="alert" style={styles.error}>{formError}</Text>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={() => { setAdding(false); setFormError(null); }} accessibilityRole="button" style={({ pressed }) => [styles.formBtn, styles.formGhost, pressed && styles.pressed]}><Text style={styles.ghostText}>Đóng</Text></Pressable>
            <Pressable onPress={() => void invite()} disabled={busy === 'invite'} accessibilityRole="button" style={({ pressed }) => [styles.formBtn, styles.formMain, pressed && styles.pressed]}>
              {busy === 'invite' ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.formMainText}>Gửi lời mời</Text>}
            </Pressable>
          </View>
          <Text style={styles.sub}>Thợ mở Fix&Go bằng số này, vào Hồ sơ và bấm Tham gia. Tài khoản của họ chỉ thay đổi sau khi họ đồng ý.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  title: { color: '#172033', fontSize: 16, fontWeight: '900' },
  notice: { backgroundColor: '#FFFAEB', color: '#B54708', borderRadius: 12, padding: 12, fontSize: 12 },
  error: { color: '#B42318', backgroundColor: '#FEF3F2', borderRadius: 12, padding: 10, fontSize: 12, fontWeight: '700' },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#EEF2F6', padding: 14, color: '#667085', fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#EEF2F6', padding: 13 },
  rowDashed: { borderStyle: 'dashed', borderColor: palette.border },
  name: { color: '#172033', fontSize: 14, fontWeight: '800' },
  sub: { color: '#667085', fontSize: 12 },
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '800' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  ghostBtn: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#EEF2F6', alignItems: 'center', justifyContent: 'center' },
  ghostText: { color: '#172033', fontSize: 13, fontWeight: '800' },
  addBtn: { minHeight: 50, borderRadius: 16, borderWidth: 2, borderStyle: 'dashed', borderColor: palette.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  addText: { color: palette.accent, fontSize: 14, fontWeight: '900' },
  form: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: palette.border, padding: 14, gap: 8 },
  fieldLabel: { color: '#667085', fontSize: 12 },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: '#E4E7EC', backgroundColor: '#F8FAFC', paddingHorizontal: 12, color: '#172033', fontSize: 15 },
  formBtn: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  formGhost: { backgroundColor: '#EEF2F6' },
  formMain: { backgroundColor: palette.accent },
  formMainText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
});
