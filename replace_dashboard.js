const fs = require('fs');
let code = fs.readFileSync('src/app/(mechanic)/dashboard.tsx', 'utf8');
code = code.replace(
  'import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView, Animated, Alert, Image } from "react-native";',
  'import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView, ScrollView, Animated, Alert, Image } from "react-native";\nimport MapView, { Circle } from "react-native-maps";'
);
const oldMap = `{/* Heatmap placeholder */}
        <View style={s.heatCard}>
          <View style={s.heatHeader}>
            <View style={s.heatDot} />
            <Text style={s.heatTitle}>Bản đồ nhu cầu khu vực Q.1</Text>
            <Text style={s.heatBadge}>Nhu cầu cao</Text>
          </View>
          <View style={s.heatMap}>
            <Ionicons name="map" size={40} color="#90CAF9" />
            <Text style={s.heatMapText}>14 sự cố đang chờ điều phối • Bán kính 2.5 km</Text>
          </View>
        </View>`;

const newMap = `{/* Heatmap */}
        <View style={s.heatCard}>
          <View style={s.heatHeader}>
            <View style={s.heatDot} />
            <Text style={s.heatTitle}>Bản đồ nhu cầu khu vực Q.1</Text>
            <Text style={s.heatBadge}>Nhu cầu cao</Text>
          </View>
          <View style={s.heatMap}>
            <MapView
              style={StyleSheet.absoluteFillObject}
              initialRegion={{
                latitude: 10.762622,
                longitude: 106.660172,
                latitudeDelta: 0.05,
                longitudeDelta: 0.05,
              }}
              scrollEnabled={false}
              zoomEnabled={false}
              pitchEnabled={false}
              rotateEnabled={false}
            >
              <Circle
                center={{ latitude: 10.762622, longitude: 106.660172 }}
                radius={800}
                fillColor="rgba(229,57,53,0.3)"
                strokeColor="rgba(229,57,53,0.5)"
                strokeWidth={1}
              />
              <Circle
                center={{ latitude: 10.772622, longitude: 106.670172 }}
                radius={600}
                fillColor="rgba(229,57,53,0.2)"
                strokeColor="rgba(229,57,53,0.4)"
                strokeWidth={1}
              />
            </MapView>
            <View style={s.heatOverlay}>
              <Text style={s.heatMapText}>14 sự cố đang chờ điều phối</Text>
            </View>
          </View>
        </View>`;

code = code.replace(oldMap, newMap);

const oldStyles = `heatMap: { height: 120, backgroundColor: "#BBDEFB", borderRadius: 10, alignItems: "center", justifyContent: "center", gap: 8 },
  heatMapText: { fontSize: 12, color: "#1565C0", fontWeight: "600", textAlign: "center" },`;

const newStyles = `heatMap: { height: 140, backgroundColor: "#BBDEFB", borderRadius: 10, overflow: "hidden", position: "relative" },
  heatOverlay: { position: "absolute", bottom: 8, left: 8, right: 8, backgroundColor: "rgba(255,255,255,0.9)", borderRadius: 6, paddingVertical: 4, alignItems: "center" },
  heatMapText: { fontSize: 11, color: "#1565C0", fontWeight: "700" },`;

code = code.replace(oldStyles, newStyles);
fs.writeFileSync('src/app/(mechanic)/dashboard.tsx', code);
console.log("Replaced dashboard.tsx");
