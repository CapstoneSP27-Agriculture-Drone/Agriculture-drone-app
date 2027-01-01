# ==========================================
# Bước 1: Build ứng dụng (Build Stage)
# ==========================================
FROM maven:3.9.6-eclipse-temurin-21 AS builder

WORKDIR /app

# Copy file cấu hình thư viện vào trước để tận dụng cache của Docker
COPY pom.xml .

# Tải trước các thư viện (các lần build sau nhanh hơn nếu pom.xml không đổi)
RUN mvn -B dependency:go-offline

COPY src ./src

# Bỏ qua test ở bước này: CI (.github/workflows/ci.yml) đã chạy toàn bộ test trước khi merge.
RUN mvn -B clean package -DskipTests

# ==========================================
# Bước 2: Chạy ứng dụng (Run Stage)
# ==========================================
# Đổi từ Alpine (musl) sang Ubuntu (glibc) để thử lỗi SSL handshake với Supabase
FROM eclipse-temurin:21-jre

# wget cho HEALTHCHECK
RUN apt-get update && apt-get install -y --no-install-recommends wget \
    && rm -rf /var/lib/apt/lists/*

# Không chạy bằng root
RUN groupadd -r app && useradd -r -g app app
WORKDIR /app

COPY --from=builder /app/target/*.jar app.jar

# Tải sẵn 2 model ONNX (YuNet + SFace) từ OpenCV Zoo để xác thực khuôn mặt cục bộ
RUN mkdir -p /app/models \
    && wget -qO /app/models/face_detection_yunet_2023mar.onnx \
       "https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx" \
    && wget -qO /app/models/face_recognition_sface_2021dec.onnx \
       "https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx" \
    && test -s /app/models/face_detection_yunet_2023mar.onnx \
    && test -s /app/models/face_recognition_sface_2021dec.onnx

# Thư mục dành cho STORAGE_PROVIDER=local (chỉ để dev). Production dùng Supabase Storage.
RUN mkdir -p .local/uploads .local/private-uploads && chown -R app:app /app
USER app

# Giới hạn heap ở 60% RAM để chừa headroom native/off-heap cho ONNX Runtime trên container 512MB.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:+ExitOnOutOfMemoryError"

# Render tự ghi đè bằng biến môi trường PORT
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD wget -qO- "http://localhost:${PORT:-8080}/api/v1/ping" > /dev/null || exit 1

ENTRYPOINT ["java", "-jar", "app.jar"]