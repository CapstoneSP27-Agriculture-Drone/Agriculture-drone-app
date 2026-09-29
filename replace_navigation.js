const fs = require('fs');
let code = fs.readFileSync('src/app/(mechanic)/navigation.tsx', 'utf8');
code = code.replace(
  'import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView, Linking, Image, ActivityIndicator } from "react-native";',
  'import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView, Linking, Image, ActivityIndicator } from "react-native";\nimport MapView, { Marker } from "react-native-maps";'
);
const oldMap = `{/* Map placeholder */}
      <View style={s.mapBox}>
        {/* Route info pill */}
        <View style={s.routePill}>
          <View style={s.routeDot} />
          <Text style={s.routeDist}>Còn 850m</Text>
          <Text style={s.routeSep}>•</Text>
          <Text style={s.routeEta}>~3 phút</Text>
        </View>

        {/* Compass */}
        <TouchableOpacity style={s.compassBtn} onPress={() => setSpeed((p) => p === 32 ? 38 : 32)}>
          <Ionicons name="compass" size={22} color="#FFF" />
        </TouchableOpacity>

        {/* Map center icon */}
        <View style={s.mapCenter}>
          <Ionicons name="navigate" size={48} color="#1565C0" />
          <Text style={s.mapLabel}>Đang điều hướng đến khách</Text>
        </View>

        {/* Moving marker */}
        <View style={s.markerBox}>
          <View style={s.marker}><Ionicons name="navigate" size={22} color="#FFF" /></View>
          <Text style={s.markerLabel}>Xe của bạn</Text>
        </View>
      </View>`;

const newMap = `{/* Live Map */}
      <View style={s.mapBox}>
        <MapView
          style={StyleSheet.absoluteFillObject}
          initialRegion={{
            latitude: live?.lat ?? 10.762622,
            longitude: live?.lng ?? 106.660172,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          }}
        >
          {/* Customer */}
          <Marker coordinate={{ latitude: live?.lat ?? 10.762622, longitude: live?.lng ?? 106.660172 }}>
            <View style={s.markerCust}><Ionicons name="person" size={22} color="#FFF" /></View>
            <Text style={s.markerLabelCust}>Khách hàng</Text>
          </Marker>
          {/* Mechanic */}
          <Marker coordinate={{ latitude: (live?.lat ?? 10.762622) - 0.008, longitude: (live?.lng ?? 106.660172) - 0.008 }}>
            <View style={s.markerMech}><Ionicons name="navigate" size={22} color="#FFF" /></View>
            <Text style={s.markerLabelMech}>Bạn (Thợ)</Text>
          </Marker>
        </MapView>
        
        {/* Route info pill */}
        <View style={s.routePill}>
          <View style={s.routeDot} />
          <Text style={s.routeDist}>Còn 850m</Text>
          <Text style={s.routeSep}>•</Text>
          <Text style={s.routeEta}>~3 phút</Text>
        </View>

        {/* Compass */}
        <TouchableOpacity style={s.compassBtn} onPress={() => setSpeed((p) => p === 32 ? 38 : 32)}>
          <Ionicons name="compass" size={22} color="#FFF" />
        </TouchableOpacity>
      </View>`;

code = code.replace(oldMap, newMap);

const oldStyles = `mapCenter: { alignItems: "center", gap: 6 },
  mapLabel: { fontSize: 14, fontWeight: "600", color: "#1565C0" },
  markerBox: { position: "absolute", bottom: 20, alignItems: "center" },
  marker: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#1565C0", alignItems: "center", justifyContent: "center", shadowColor: "#1565C0", shadowOpacity: 0.5, shadowRadius: 8, elevation: 6 },
  markerLabel: { marginTop: 4, fontSize: 11, fontWeight: "700", backgroundColor: "rgba(0,0,0,0.7)", color: "#FFF", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },`;

const newStyles = `mapCenter: { alignItems: "center", gap: 6 },
  mapLabel: { fontSize: 14, fontWeight: "600", color: "#1565C0" },
  markerBox: { position: "absolute", bottom: 20, alignItems: "center" },
  markerCust: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#1565C0", alignItems: "center", justifyContent: "center", shadowColor: "#1565C0", shadowOpacity: 0.5, shadowRadius: 8, elevation: 6, borderWidth: 2, borderColor: "#FFF" },
  markerMech: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#F9A825", alignItems: "center", justifyContent: "center", shadowColor: "#F9A825", shadowOpacity: 0.5, shadowRadius: 8, elevation: 6, borderWidth: 2, borderColor: "#FFF" },
  markerLabelCust: { marginTop: 4, fontSize: 11, fontWeight: "700", backgroundColor: "rgba(0,0,0,0.7)", color: "#FFF", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  markerLabelMech: { marginTop: 4, fontSize: 11, fontWeight: "700", backgroundColor: "rgba(249,168,37,0.9)", color: "#FFF", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },`;

code = code.replace(oldStyles, newStyles);
fs.writeFileSync('src/app/(mechanic)/navigation.tsx', code);
console.log("Replaced navigation.tsx");
