package com.droneapp.kyc;

import com.droneapp.module.iam.service.UserService;
import com.droneapp.module.kyc.dto.KycAiDtos;
import com.droneapp.module.kyc.service.FaceImageProcessor;
import com.droneapp.module.kyc.service.OnnxFaceVerificationService;
import com.droneapp.module.kyc.service.YuNetPostProcessor;
import com.droneapp.module.kyc.service.YuNetPostProcessor.FaceDetection;
import com.droneapp.shared.config.FaceVerificationProperties;
import com.droneapp.shared.exception.ApiException;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class OnnxFaceVerificationServiceTest {

    @Test
    void umeyamaSimilarityTransformRecoversRotationScaleTranslationAndAlignsTo112() {
        double angle = Math.toRadians(18.0);
        double scale = 1.6;
        double tx = 120.0;
        double ty = 80.0;
        double cos = Math.cos(angle);
        double sin = Math.sin(angle);

        // Apply forward transform from ARCFACE_REF_112 -> simulated image landmarks
        double[][] ref = FaceImageProcessor.ARCFACE_REF_112;
        double[][] imgLandmarks = new double[5][2];
        for (int i = 0; i < 5; i++) {
            double rx = ref[i][0];
            double ry = ref[i][1];
            imgLandmarks[i][0] = scale * (cos * rx - sin * ry) + tx;
            imgLandmarks[i][1] = scale * (sin * rx + cos * ry) + ty;
        }

        // Estimate inverse similarity transform: imgLandmarks -> ARCFACE_REF_112
        FaceImageProcessor.SimilarityTransform est =
                FaceImageProcessor.estimateSimilarityTransform(imgLandmarks, ref);
        for (int i = 0; i < 5; i++) {
            double[] mapped = est.apply(imgLandmarks[i][0], imgLandmarks[i][1]);
            assertThat(mapped[0]).isCloseTo(ref[i][0], within(1e-4));
            assertThat(mapped[1]).isCloseTo(ref[i][1], within(1e-4));
        }

        // Draw a bright red dot at the simulated nose landmark and verify it aligns near ARCFACE_REF_112[2]
        BufferedImage src = new BufferedImage(480, 480, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = src.createGraphics();
        g.setColor(Color.BLACK);
        g.fillRect(0, 0, 480, 480);
        g.setColor(Color.RED);
        g.fillOval((int) Math.round(imgLandmarks[2][0]) - 6, (int) Math.round(imgLandmarks[2][1]) - 6, 12, 12);
        g.dispose();

        BufferedImage aligned = FaceImageProcessor.alignFace112(src, imgLandmarks);
        assertThat(aligned.getWidth()).isEqualTo(112);
        assertThat(aligned.getHeight()).isEqualTo(112);
        assertThat(aligned.getType()).isEqualTo(BufferedImage.TYPE_INT_RGB);

        int noseRgb = aligned.getRGB((int) Math.round(ref[2][0]), (int) Math.round(ref[2][1]));
        int r = (noseRgb >> 16) & 0xFF;
        int gr = (noseRgb >> 8) & 0xFF;
        int b = noseRgb & 0xFF;
        assertThat(r).isGreaterThan(220);
        assertThat(gr).isLessThan(30);
        assertThat(b).isLessThan(30);

        float[] sfaceTensor = FaceImageProcessor.toSFaceTensor(aligned);
        int plane = 112 * 112;
        int noseIdx = (int) Math.round(ref[2][1]) * 112 + (int) Math.round(ref[2][0]);
        assertThat(sfaceTensor.length).isEqualTo(3 * plane);
        // Verify RGB channel ordering (R plane high, G/B planes low)
        assertThat(sfaceTensor[noseIdx]).isGreaterThan(220f);
        assertThat(sfaceTensor[plane + noseIdx]).isLessThan(30f);
        assertThat(sfaceTensor[2 * plane + noseIdx]).isLessThan(30f);
    }

    @Test
    void exifOrientationParserAndUprightTransformRotateCameraSelfies() throws Exception {
        BufferedImage landscape = new BufferedImage(80, 40, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = landscape.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 80, 40);
        g.setColor(Color.BLUE);
        g.fillRect(0, 0, 10, 10);
        g.dispose();

        ByteArrayOutputStream jpegOut = new ByteArrayOutputStream();
        ImageIO.write(landscape, "jpg", jpegOut);
        byte[] baseJpeg = jpegOut.toByteArray();

        assertThat(FaceImageProcessor.readExifOrientation(baseJpeg)).isEqualTo(1);

        byte[] orient6 = injectExifOrientation(baseJpeg, 6, true); // little-endian, 90 CW
        assertThat(FaceImageProcessor.readExifOrientation(orient6)).isEqualTo(6);
        BufferedImage upright6 = FaceImageProcessor.readUprightImage(orient6);
        assertThat(upright6.getWidth()).isEqualTo(40);
        assertThat(upright6.getHeight()).isEqualTo(80);

        byte[] orient8 = injectExifOrientation(baseJpeg, 8, false); // big-endian, 270 CW
        assertThat(FaceImageProcessor.readExifOrientation(orient8)).isEqualTo(8);
        BufferedImage upright8 = FaceImageProcessor.readUprightImage(orient8);
        assertThat(upright8.getWidth()).isEqualTo(40);
        assertThat(upright8.getHeight()).isEqualTo(80);
    }

    @Test
    void l2NormalizeAndCosineSimilarityProduceExpectedMetrics() {
        float[] a = {3.0f, 4.0f, 0.0f};
        float[] b = {6.0f, 8.0f, 0.0f};
        float[] ortho = {0.0f, 0.0f, 5.0f};
        float[] opposite = {-3.0f, -4.0f, 0.0f};

        float[] normA = FaceImageProcessor.l2Normalize(a);
        assertThat(normA[0]).isCloseTo(0.6f, within(1e-5f));
        assertThat(normA[1]).isCloseTo(0.8f, within(1e-5f));

        assertThat(FaceImageProcessor.cosineSimilarity(a, b)).isCloseTo(1.0, within(1e-6));
        assertThat(FaceImageProcessor.cosineSimilarity(a, ortho)).isCloseTo(0.0, within(1e-6));
        assertThat(FaceImageProcessor.cosineSimilarity(a, opposite)).isCloseTo(-1.0, within(1e-6));
    }

    @Test
    void yunetPostProcessorDecodesBoxesLandmarksAndAppliesNms() {
        int padW = 64;
        int padH = 64;
        Map<Integer, float[]> cls = new HashMap<>();
        Map<Integer, float[]> obj = new HashMap<>();
        Map<Integer, float[]> bbox = new HashMap<>();
        Map<Integer, float[]> kps = new HashMap<>();

        for (int s : YuNetPostProcessor.STRIDES) {
            int n = (padW / s) * (padH / s);
            cls.put(s, new float[n]);
            obj.put(s, new float[n]);
            bbox.put(s, new float[n * 4]);
            kps.put(s, new float[n * 10]);
        }

        // Stride 16 -> 4x4 grid. Put strong detection at (r=1, c=1) and overlapping weaker one at (r=1, c=2).
        int s16Cols = padW / 16;
        int idxStrong = 1 * s16Cols + 1;
        cls.get(16)[idxStrong] = 0.81f;
        obj.get(16)[idxStrong] = 1.0f; // sqrt(0.81 * 1.0) = 0.90
        bbox.get(16)[idxStrong * 4] = 0.5f;
        bbox.get(16)[idxStrong * 4 + 1] = 0.5f;
        bbox.get(16)[idxStrong * 4 + 2] = (float) Math.log(2.0); // w = 32
        bbox.get(16)[idxStrong * 4 + 3] = (float) Math.log(2.0); // h = 32
        kps.get(16)[idxStrong * 10] = 0.25f;
        kps.get(16)[idxStrong * 10 + 1] = 0.25f;

        // Overlapping weaker candidate heavily overlapping strong box
        int idxWeak = 1 * s16Cols + 2;
        cls.get(16)[idxWeak] = 0.64f;
        obj.get(16)[idxWeak] = 1.0f; // score = 0.80
        bbox.get(16)[idxWeak * 4] = -0.4f;
        bbox.get(16)[idxWeak * 4 + 1] = 0.5f;
        bbox.get(16)[idxWeak * 4 + 2] = (float) Math.log(2.0);
        bbox.get(16)[idxWeak * 4 + 3] = (float) Math.log(2.0);

        // Separate detection on stride 32 -> 2x2 grid at (r=1, c=1)
        int idxSeparate = 3;
        cls.get(32)[idxSeparate] = 0.49f;
        obj.get(32)[idxSeparate] = 1.0f; // score = 0.70
        bbox.get(32)[idxSeparate * 4] = 0.5f;
        bbox.get(32)[idxSeparate * 4 + 1] = 0.5f;
        bbox.get(32)[idxSeparate * 4 + 2] = (float) Math.log(0.5); // w = 16
        bbox.get(32)[idxSeparate * 4 + 3] = (float) Math.log(0.5); // h = 16

        List<FaceDetection> detections = YuNetPostProcessor.decode(
                cls, obj, bbox, kps, padW, padH, 0.5f, 0.60f, 0.30f);

        assertThat(detections).hasSize(2);
        FaceDetection top = detections.getFirst();
        assertThat(top.score()).isCloseTo(0.90f, within(1e-4f));
        // cx = (1 + 0.5)*16 = 24, w = 32 -> x1 = 8, divided by scale 0.5 -> 16
        assertThat(top.x()).isCloseTo(16.0f, within(1e-3f));
        assertThat(top.width()).isCloseTo(64.0f, within(1e-3f));
        assertThat(top.landmarks()[0][0]).isCloseTo(40.0, within(1e-3)); // (1 + 0.25)*16 / 0.5
        assertThat(detections.get(1).score()).isCloseTo(0.70f, within(1e-4f));
    }

    @Test
    void evaluateDetectionsAndCosineThresholdMappingEnforceSafetyRules() {
        FaceDetection oneFace = new FaceDetection(0, 0, 100, 120, 0.95f, FaceImageProcessor.ARCFACE_REF_112);
        double threshold = 0.40;
        double approve = UserService.AUTO_APPROVE_FACE_SIMILARITY_THRESHOLD;

        // 0 faces on ID card
        KycAiDtos.FaceCompareResult noIdFace = OnnxFaceVerificationService.evaluateDetections(
                List.of(), List.of(oneFace), threshold, () -> 0.9);
        assertThat(noIdFace.isMatch()).isFalse();
        assertThat(noIdFace.reason()).contains("CCCD");

        // 0 faces on selfie
        KycAiDtos.FaceCompareResult noSelfieFace = OnnxFaceVerificationService.evaluateDetections(
                List.of(oneFace), List.of(), threshold, () -> 0.9);
        assertThat(noSelfieFace.isMatch()).isFalse();
        assertThat(noSelfieFace.reason()).contains("ảnh chân dung");

        // >1 faces on selfie
        KycAiDtos.FaceCompareResult multiSelfie = OnnxFaceVerificationService.evaluateDetections(
                List.of(oneFace), List.of(oneFace, oneFace), threshold, () -> 0.9);
        assertThat(multiSelfie.isMatch()).isFalse();
        assertThat(multiSelfie.reason()).contains("nhiều hơn 1 khuôn mặt");

        // Exact threshold match
        KycAiDtos.FaceCompareResult atThreshold = OnnxFaceVerificationService.evaluateDetections(
                List.of(oneFace), List.of(oneFace), threshold, () -> 0.40);
        assertThat(atThreshold.isMatch()).isTrue();
        assertThat(atThreshold.similarity()).isEqualTo(approve);

        // Above threshold match
        KycAiDtos.FaceCompareResult highMatch = OnnxFaceVerificationService.evaluateDetections(
                List.of(oneFace), List.of(oneFace), threshold, () -> 0.58);
        assertThat(highMatch.isMatch()).isTrue();
        assertThat(highMatch.similarity()).isGreaterThan(approve);

        // Below threshold mismatch
        KycAiDtos.FaceCompareResult mismatch = OnnxFaceVerificationService.evaluateDetections(
                List.of(oneFace), List.of(oneFace), threshold, () -> 0.35);
        assertThat(mismatch.isMatch()).isFalse();
        assertThat(mismatch.similarity()).isLessThan(approve);
    }

    @Test
    void missingModelFilesDoNotCrashStartupAndThrow503WhenInvoked() {
        var props = new FaceVerificationProperties("onnx", new FaceVerificationProperties.OnnxProperties(
                "models/does-not-exist-yunet.onnx",
                "models/does-not-exist-sface.onnx",
                0.40, 0.60f, 0.30f, 640, 2));
        OnnxFaceVerificationService svc = new OnnxFaceVerificationService(props);

        assertThat(svc.isConfigured()).isFalse();
        assertThatThrownBy(() -> svc.compareFaces(new byte[]{1}, "image/jpeg", new byte[]{2}, "image/jpeg"))
                .isInstanceOf(ApiException.class)
                .satisfies(ex -> {
                    ApiException api = (ApiException) ex;
                    assertThat(api.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(api.getCode()).isEqualTo("FACE_MODEL_NOT_CONFIGURED");
                });
        svc.close();
    }

    @Test
    void rectangularImagePadsToStatic640x640AndMapsLandmarksBackToOriginalBounds() {
        // Wide rectangular image (1200x540) -> scale = 640 / 1200 = 0.5333..., resized to 640x288 at top-left (0,0)
        BufferedImage wide = new BufferedImage(1200, 540, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = wide.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 1200, 540);
        g.dispose();

        FaceImageProcessor.YuNetInput input = FaceImageProcessor.prepareYuNetInput(wide, 640, 640);
        assertThat(input.padWidth()).isEqualTo(640);
        assertThat(input.padHeight()).isEqualTo(640);
        assertThat(input.chwBgr().length).isEqualTo(3 * 640 * 640);
        assertThat(input.scale()).isCloseTo(640.0f / 1200.0f, within(1e-5f));

        // Top-left (0, 0) belongs to the image (white = 255), bottom padding row y=600 must be black (0)
        assertThat(input.chwBgr()[0]).isEqualTo(255.0f);
        assertThat(input.chwBgr()[600 * 640 + 10]).isEqualTo(0.0f);

        // Portrait rectangular image (540x1200) -> also pads to 640x640
        BufferedImage tall = new BufferedImage(540, 1200, BufferedImage.TYPE_INT_RGB);
        FaceImageProcessor.YuNetInput tallInput = FaceImageProcessor.prepareYuNetInput(tall, 640, 640);
        assertThat(tallInput.padWidth()).isEqualTo(640);
        assertThat(tallInput.padHeight()).isEqualTo(640);
        assertThat(tallInput.chwBgr().length).isEqualTo(3 * 640 * 640);

        // Decode a synthetic detection at stride 32 (20x20 grid) and verify coordinates map back & clamp cleanly
        Map<Integer, float[]> cls = new HashMap<>();
        Map<Integer, float[]> obj = new HashMap<>();
        Map<Integer, float[]> bbox = new HashMap<>();
        Map<Integer, float[]> kps = new HashMap<>();
        for (int s : YuNetPostProcessor.STRIDES) {
            int n = (640 / s) * (640 / s);
            cls.put(s, new float[n]);
            obj.put(s, new float[n]);
            bbox.put(s, new float[n * 4]);
            kps.put(s, new float[n * 10]);
        }
        int cols32 = 640 / 32; // 20
        int idx = 4 * cols32 + 10; // r=4, c=10 -> center in 640x640 at (320, 128) -> original (600, 240)
        cls.get(32)[idx] = 0.90f;
        obj.get(32)[idx] = 0.90f;
        bbox.get(32)[idx * 4] = 0.0f;
        bbox.get(32)[idx * 4 + 1] = 0.0f;
        bbox.get(32)[idx * 4 + 2] = (float) Math.log(2.0); // 64px in 640 -> 120px in 1200
        bbox.get(32)[idx * 4 + 3] = (float) Math.log(2.0);
        // Put landmark 0 at exact cell center (320, 128) -> maps to (600, 240) in 1200x540
        kps.get(32)[idx * 10] = 0.0f;
        kps.get(32)[idx * 10 + 1] = 0.0f;
        // Put landmark 1 out-of-bounds y (e.g. in padding region y=400 -> 750 > 540) to verify clamping to 540
        kps.get(32)[idx * 10 + 2] = 0.0f;
        kps.get(32)[idx * 10 + 3] = 10.0f;

        List<FaceDetection> detections = YuNetPostProcessor.decode(
                cls, obj, bbox, kps, 640, 640, input.scale(), 1200, 540, 0.60f, 0.30f);
        assertThat(detections).hasSize(1);
        FaceDetection d = detections.getFirst();
        assertThat(d.landmarks()[0][0]).isCloseTo(600.0, within(1e-2));
        assertThat(d.landmarks()[0][1]).isCloseTo(240.0, within(1e-2));
        assertThat(d.landmarks()[1][1]).isEqualTo(540.0); // clamped to origH
    }

    @Test
    void liveOnnxModelsHandleNonSquare1200x540ImageWithoutOrtException() throws Exception {
        var props = new FaceVerificationProperties("onnx", FaceVerificationProperties.OnnxProperties.defaults());
        OnnxFaceVerificationService svc = new OnnxFaceVerificationService(props);
        try {
            Assumptions.assumeTrue(svc.isConfigured(),
                    "Skipping live ONNX sanity check because models/*.onnx are not downloaded.");

            BufferedImage wide = new BufferedImage(1200, 540, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = wide.createGraphics();
            g.setColor(Color.LIGHT_GRAY);
            g.fillRect(0, 0, 1200, 540);
            g.dispose();

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(wide, "jpg", baos);
            byte[] jpegBytes = baos.toByteArray();

            // Must execute YuNet [1, 3, 640, 640] without throwing OrtException
            KycAiDtos.FaceCompareResult res = svc.compareFaces(jpegBytes, "image/jpeg", jpegBytes, "image/jpeg");
            assertThat(res.isMatch()).isFalse();
            assertThat(res.reason()).contains("Không phát hiện khuôn mặt");
        } finally {
            svc.close();
        }
    }

    /**
     * Injects a minimal APP1 Exif segment carrying only the TIFF Orientation tag (0x0112).
     */
    private static byte[] injectExifOrientation(byte[] jpeg, int orientation, boolean littleEndian) {
        ByteArrayOutputStream seg = new ByteArrayOutputStream();
        // APP1 marker
        seg.write(0xFF);
        seg.write(0xE1);
        // Segment length: 2 (len) + 6 ("Exif\0\0") + 8 (TIFF header) + 2 (count) + 12 (entry) + 4 (nextIFD) = 34
        seg.write(0x00);
        seg.write(34);
        // Exif header
        seg.write('E');
        seg.write('x');
        seg.write('i');
        seg.write('f');
        seg.write(0);
        seg.write(0);
        // TIFF byte order
        if (littleEndian) {
            seg.write('I');
            seg.write('I');
            seg.write(0x2A);
            seg.write(0x00);
            seg.write(0x08);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x00);
            // IFD entry count = 1
            seg.write(0x01);
            seg.write(0x00);
            // Tag 0x0112, Type 3 (SHORT), Count 1, Value = orientation
            seg.write(0x12);
            seg.write(0x01);
            seg.write(0x03);
            seg.write(0x00);
            seg.write(0x01);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(orientation & 0xFF);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x00);
        } else {
            seg.write('M');
            seg.write('M');
            seg.write(0x00);
            seg.write(0x2A);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x08);
            // IFD entry count = 1
            seg.write(0x00);
            seg.write(0x01);
            // Tag 0x0112, Type 3 (SHORT), Count 1, Value = orientation
            seg.write(0x01);
            seg.write(0x12);
            seg.write(0x00);
            seg.write(0x03);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x00);
            seg.write(0x01);
            seg.write(0x00);
            seg.write(orientation & 0xFF);
            seg.write(0x00);
            seg.write(0x00);
        }
        // Next IFD offset = 0
        seg.write(0);
        seg.write(0);
        seg.write(0);
        seg.write(0);

        byte[] app1 = seg.toByteArray();
        byte[] out = new byte[jpeg.length + app1.length];
        out[0] = jpeg[0];
        out[1] = jpeg[1];
        System.arraycopy(app1, 0, out, 2, app1.length);
        System.arraycopy(jpeg, 2, out, 2 + app1.length, jpeg.length - 2);
        return out;
    }
}
