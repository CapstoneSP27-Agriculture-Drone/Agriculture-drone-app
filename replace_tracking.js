const fs = require('fs');
let code = fs.readFileSync('src/app/(customer)/tracking.tsx', 'utf8');
code = code.replace(
  'import { Ionicons } from "@expo/vector-icons";',
  'import { Ionicons } from "@expo/vector-icons";\nimport MapView, { Marker } from "react-native-maps";'
);
const oldMap = `{/* Map placeholder */}
        <View style={s.mapBox}>
          <View style={s.etaPill}>
            <View style={s.liveDot} />
            <Text style={s.etaText}>{arrived ? (live?.status ?? "Đang xử lý") : "Đến trong 6 - 8 phút"}</Text>
            <Text style={s.etaDist}>• 1.2 km</Text>
          </View>
          <View style={s.mapCenter}>
            <Ionicons name="navigate" size={48} color="#1565C0" />
            <Text style={s.mapLabel}>Thợ đang di chuyển đến bạn</Text>
          </View>
          <View style={s.addrPill}>
            <Ionicons name="location" size={14} color="#1565C0" />
            <Text style={s.addrPillText} numberOfLines={1}>{live?.addressText ?? "242 Cống Quỳnh, Q.1"}</Text>
          </View>
        </View>`;

const newMap = `{/* Live Map */}
        <View style={s.mapBox}>
          <MapView
            style={StyleSheet.absoluteFill}
            initialRegion={{
              latitude: live?.lat ?? 10.762622,
              longitude: live?.lng ?? 106.660172,
              latitudeDelta: 0.02,
              longitudeDelta: 0.02,
            }}
          >
            <Marker coordinate={{ latitude: live?.lat ?? 10.762622, longitude: live?.lng ?? 106.660172 }}>
              <View style={s.markerCust}><Ionicons name="person" size={16} color="#FFF" /></View>
            </Marker>
            <Marker coordinate={{ latitude: live?.partner?.lat ?? (live?.lat ?? 10.762622) - 0.005, longitude: live?.partner?.lng ?? (live?.lng ?? 106.660172) - 0.005 }}>
              <View style={s.markerMech}><Ionicons name="build" size={16} color="#FFF" /></View>
            </Marker>
          </MapView>
          <View style={s.etaPill}>
            <View style={s.liveDot} />
            <Text style={s.etaText}>{arrived ? (live?.status ?? "Đang xử lý") : "Đến trong 6 - 8 phút"}</Text>
            <Text style={s.etaDist}>• 1.2 km</Text>
          </View>
          <View style={s.addrPill}>
            <Ionicons name="location" size={14} color="#1565C0" />
            <Text style={s.addrPillText} numberOfLines={1}>{live?.addressText ?? "242 Cống Quỳnh, Q.1"}</Text>
          </View>
        </View>`;

code = code.replace(oldMap, newMap);

const oldStyles = `mapCenter: { alignItems: "center", gap: 8 },
  mapLabel: { fontSize: 14, fontWeight: "600", color: "#1565C0" },`;

const newStyles = `mapCenter: { alignItems: "center", gap: 8 },
  mapLabel: { fontSize: 14, fontWeight: "600", color: "#1565C0" },
  markerCust: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#1565C0", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFF" },
  markerMech: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#F9A825", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#FFF" },`;

code = code.replace(oldStyles, newStyles);
fs.writeFileSync('src/app/(customer)/tracking.tsx', code);
console.log("Replaced tracking.tsx");
