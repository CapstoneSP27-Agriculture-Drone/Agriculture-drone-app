import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';

import { acceptInvitation, declineInvitation, Invitation, listMyInvitations } from '../api/invitations';
import { AuthPalettes } from '../constants/theme';

const palette = AuthPalettes.partner;

interface Props {
  /** Gọi sau khi chấp nhận thành công: App tải lại tài khoản và chuyển sang app Đối tác nếu vai trò đổi. */
  onJoined: () => void;
}

/**
 * Lời mời vào tiệm gửi tới SĐT của tài khoản này. Chấp nhận là quyết định của chính người được mời:
 * khách trở thành nhân viên tiệm (vẫn cần admin duyệt hồ sơ KYC của riêng mình). Không hiện gì khi không có lời mời.
 */
export function InvitationsCard({ onJoined }: Props) {
  const [items, setItems] = useState<Invitation[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    listMyInvitations().then(setItems).catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  if (items.length === 0) return null;

  const doAccept = async (inv: Invitation) => {
    setBusy(inv.id);
    try {
      await acceptInvitation(inv.id);
      Toast.show({ type: 'success', text1: `Bạn đã vào ${inv.shopName ?? 'tiệm'}` });
      onJoined();
    } catch (e: unknown) {
      Toast.show({ type: 'error', text1: 'Không chấp nhận được', text2: e instanceof Error ? e.message : undefined });
      load();
    } finally {
      setBusy(null);
    }
  };

  const accept = (inv: Invitation) =>
    Alert.alert(
      `Tham gia ${inv.shopName ?? 'tiệm này'}?`,
      'Tài khoản của bạn sẽ chuyển sang app Đối tác và cần Fix&Go duyệt hồ sơ trước khi nhận đơn.',
      [{ text: 'Để sau', style: 'cancel' }, { text: 'Tham gia', onPress: () => void doAccept(inv) }],
    );

  const decline = async (inv: Invitation) => {
    setBusy(inv.id);
    try {
      await declineInvitation(inv.id);
      setItems((l) => l.filter((x) => x.id !== inv.id));
    } catch (e: unknown) {
      Toast.show({ type: 'error', text1: 'Không từ chối được', text2: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.card} accessibilityLabel="Lời mời vào tiệm">
      <View style={styles.head}><Ionicons name="storefront-outline" size={19} color={palette.accent} /><Text style={styles.title}>Lời mời vào tiệm</Text></View>
      {items.map((inv) => (
        <View key={inv.id} style={styles.item}>
          <Text style={styles.copy}><Text style={styles.bold}>{inv.shopName ?? 'Một tiệm sửa xe'}</Text> mời bạn làm thợ của tiệm.</Text>
          <View style={styles.row}>
            <Pressable onPress={() => void decline(inv)} disabled={busy === inv.id} accessibilityRole="button" style={({ pressed }) => [styles.btn, styles.btnGhost, pressed && styles.pressed]}>
              <Text style={styles.btnGhostText}>Từ chối</Text>
            </Pressable>
            <Pressable onPress={() => accept(inv)} disabled={busy === inv.id} accessibilityRole="button" style={({ pressed }) => [styles.btn, styles.btnMain, pressed && styles.pressed]}>
              <Text style={styles.btnMainText}>Tham gia</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: palette.border, padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: '#172033', fontSize: 14, fontWeight: '900' },
  item: { backgroundColor: '#F8FAFC', borderRadius: 12, padding: 12, gap: 10 },
  copy: { color: '#344054', fontSize: 14, lineHeight: 20 },
  bold: { fontWeight: '900', color: '#172033' },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { backgroundColor: '#EEF2F6' },
  btnGhostText: { color: '#172033', fontSize: 14, fontWeight: '800' },
  btnMain: { backgroundColor: palette.accent },
  btnMainText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
});
