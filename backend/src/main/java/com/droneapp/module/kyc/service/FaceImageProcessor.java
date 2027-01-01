package com.droneapp.module.kyc.service;

import com.droneapp.shared.exception.ApiException;
import org.springframework.http.HttpStatus;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;

/**
 * Pure-Java image preprocessing and biometric math helpers for YuNet + SFace ONNX inference
 * (no native OpenCV dependency).
 */
public final class FaceImageProcessor {
    public static final int ALIGNED_SIZE = 112;
    private static final int STRIDE_ALIGN = 32;

    /**
     * Standard InsightFace/ArcFace/SFace 5-point reference landmarks on a 112x112 canvas:
     * right eye, left eye, nose tip, right mouth corner, left mouth corner (in image viewer coordinates).
     */
    public static final double[][] ARCFACE_REF_112 = {
            {38.2946, 51.6963},
            {73.5318, 51.5014},
            {56.0252, 71.7366},
            {41.5493, 92.3655},
            {70.7299, 92.2041}
    };

    private FaceImageProcessor() { }

    public record YuNetInput(float[] chwBgr, int padWidth, int padHeight, float scale) { }

    /**
     * Orientation-preserving 2D similarity transform:
     * <pre>
     * u = a*x - b*y + tx
     * v = b*x + a*y + ty
     * </pre>
     */
    public record SimilarityTransform(double a, double b, double tx, double ty) {
        public double[] apply(double x, double y) {
            return new double[]{
                    a * x - b * y + tx,
                    b * x + a * y + ty
            };
        }
    }

    /**
     * Decodes image bytes into an upright RGB {@link BufferedImage}, honoring JPEG EXIF Orientation (1–8).
     */
    public static BufferedImage readUprightImage(byte[] bytes) {
        if (bytes == null || bytes.length == 0) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "EMPTY_FACE_IMAGES",
                    "Dữ liệu ảnh bị trống.");
        }
        int orientation = readExifOrientation(bytes);
        BufferedImage raw;
        try {
            raw = ImageIO.read(new ByteArrayInputStream(bytes));
        } catch (IOException ex) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE",
                    "Không thể đọc tệp ảnh. Vui lòng chọn ảnh JPEG hoặc PNG hợp lệ.");
        }
        if (raw == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE",
                    "Định dạng ảnh không được hỗ trợ. Vui lòng dùng ảnh JPEG hoặc PNG.");
        }
        return applyExifOrientation(raw, orientation);
    }

    /**
     * Parses JPEG APP1 EXIF Orientation tag (0x0112). Returns 1 if non-JPEG, absent, or malformed.
     */
    public static int readExifOrientation(byte[] data) {
        if (data == null || data.length < 4
                || (data[0] & 0xFF) != 0xFF || (data[1] & 0xFF) != 0xD8) {
            return 1;
        }
        int pos = 2;
        while (pos + 4 <= data.length) {
            if ((data[pos] & 0xFF) != 0xFF) {
                break;
            }
            while (pos < data.length && (data[pos] & 0xFF) == 0xFF) {
                pos++;
            }
            if (pos >= data.length) {
                break;
            }
            int marker = data[pos++] & 0xFF;
            if (marker == 0xDA || marker == 0xD9) {
                break; // SOS or EOI
            }
            if (marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
                continue; // standalone markers
            }
            if (pos + 2 > data.length) {
                break;
            }
            int segLen = u16be(data, pos);
            int payloadStart = pos + 2;
            int nextPos = pos + segLen;
            if (segLen < 2 || nextPos > data.length) {
                break;
            }
            if (marker == 0xE1 && segLen >= 16
                    && data[payloadStart] == 'E'
                    && data[payloadStart + 1] == 'x'
                    && data[payloadStart + 2] == 'i'
                    && data[payloadStart + 3] == 'f'
                    && data[payloadStart + 4] == 0
                    && data[payloadStart + 5] == 0) {
                int orientation = parseTiffOrientation(data, payloadStart + 6, nextPos);
                if (orientation >= 1 && orientation <= 8) {
                    return orientation;
                }
            }
            pos = nextPos;
        }
        return 1;
    }

    private static int parseTiffOrientation(byte[] data, int tiffStart, int limit) {
        if (tiffStart + 8 > limit) {
            return 1;
        }
        boolean littleEndian;
        if (data[tiffStart] == 'I' && data[tiffStart + 1] == 'I') {
            littleEndian = true;
        } else if (data[tiffStart] == 'M' && data[tiffStart + 1] == 'M') {
            littleEndian = false;
        } else {
            return 1;
        }
        int magic = u16(data, tiffStart + 2, littleEndian);
        if (magic != 0x002A) {
            return 1;
        }
        long ifdRel = u32(data, tiffStart + 4, littleEndian);
        if (ifdRel < 8 || tiffStart + ifdRel + 2 > limit) {
            return 1;
        }
        int ifdOffset = (int) (tiffStart + ifdRel);
        int entryCount = u16(data, ifdOffset, littleEndian);
        int entryBase = ifdOffset + 2;
        for (int i = 0; i < entryCount; i++) {
            int entryPos = entryBase + i * 12;
            if (entryPos + 12 > limit) {
                break;
            }
            int tag = u16(data, entryPos, littleEndian);
            if (tag == 0x0112) {
                int type = u16(data, entryPos + 2, littleEndian);
                if (type == 3) { // SHORT
                    int value = u16(data, entryPos + 8, littleEndian);
                    return (value >= 1 && value <= 8) ? value : 1;
                }
            }
        }
        return 1;
    }

    private static BufferedImage applyExifOrientation(BufferedImage src, int orientation) {
        int w = src.getWidth();
        int h = src.getHeight();
        boolean swap = (orientation >= 5 && orientation <= 8);
        int dstW = swap ? h : w;
        int dstH = swap ? w : h;

        BufferedImage dst = new BufferedImage(dstW, dstH, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = dst.createGraphics();
        try {
            AffineTransform tx = new AffineTransform();
            switch (orientation) {
                case 2 -> { // flip horizontal
                    tx.scale(-1.0, 1.0);
                    tx.translate(-w, 0.0);
                }
                case 3 -> { // rotate 180
                    tx.translate(w, h);
                    tx.rotate(Math.PI);
                }
                case 4 -> { // flip vertical
                    tx.scale(1.0, -1.0);
                    tx.translate(0.0, -h);
                }
                case 5 -> { // transpose
                    tx.rotate(Math.PI / 2.0);
                    tx.scale(1.0, -1.0);
                }
                case 6 -> { // rotate 90 CW
                    tx.translate(h, 0.0);
                    tx.rotate(Math.PI / 2.0);
                }
                case 7 -> { // transverse
                    tx.scale(-1.0, 1.0);
                    tx.translate(-h, 0.0);
                    tx.translate(0.0, w);
                    tx.rotate(-Math.PI / 2.0);
                }
                case 8 -> { // rotate 270 CW (90 CCW)
                    tx.translate(0.0, w);
                    tx.rotate(-Math.PI / 2.0);
                }
                default -> { /* 1 = normal */ }
            }
            g.setTransform(tx);
            g.drawImage(src, 0, 0, null);
        } finally {
            g.dispose();
        }
        return dst;
    }

    /**
     * Scales image preserving aspect ratio into a fixed {@code expectedWidth x expectedHeight} canvas
     * (top-left anchored at {@code (0, 0)}, black-padded on right/bottom) and packs NCHW BGR float32 in [0..255]
     * matching OpenCV {@code FaceDetectorYNImpl} ({@code dnn::blobFromImage(pad_image)}).
     */
    public static YuNetInput prepareYuNetInput(BufferedImage src, int expectedWidth, int expectedHeight) {
        int srcW = src.getWidth();
        int srcH = src.getHeight();
        float scale = Math.min((float) expectedWidth / srcW, (float) expectedHeight / srcH);
        int scaledW = Math.max(1, Math.min(expectedWidth, Math.round(srcW * scale)));
        int scaledH = Math.max(1, Math.min(expectedHeight, Math.round(srcH * scale)));

        BufferedImage canvas = new BufferedImage(expectedWidth, expectedHeight, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = canvas.createGraphics();
        try {
            g.setColor(Color.BLACK);
            g.fillRect(0, 0, expectedWidth, expectedHeight);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(src, 0, 0, scaledW, scaledH, null);
        } finally {
            g.dispose();
        }

        int plane = expectedWidth * expectedHeight;
        float[] tensor = new float[3 * plane];
        int[] pixels = canvas.getRGB(0, 0, expectedWidth, expectedHeight, null, 0, expectedWidth);
        for (int i = 0; i < plane; i++) {
            int argb = pixels[i];
            int r = (argb >> 16) & 0xFF;
            int gr = (argb >> 8) & 0xFF;
            int b = argb & 0xFF;
            tensor[i] = b;               // B
            tensor[plane + i] = gr;      // G
            tensor[2 * plane + i] = r;   // R
        }
        return new YuNetInput(tensor, expectedWidth, expectedHeight, scale);
    }

    public static YuNetInput prepareYuNetInput(BufferedImage src, int squareSize) {
        return prepareYuNetInput(src, squareSize, squareSize);
    }

    /**
     * Closed-form 2D Umeyama orientation-preserving similarity transform mapping {@code srcPoints} to {@code dstPoints}.
     */
    public static SimilarityTransform estimateSimilarityTransform(double[][] srcPoints, double[][] dstPoints) {
        if (srcPoints == null || dstPoints == null || srcPoints.length != dstPoints.length || srcPoints.length < 2) {
            throw new IllegalArgumentException("Expected at least 2 corresponding 2D landmark pairs.");
        }
        int n = srcPoints.length;
        double srcMeanX = 0.0, srcMeanY = 0.0;
        double dstMeanX = 0.0, dstMeanY = 0.0;
        for (int i = 0; i < n; i++) {
            srcMeanX += srcPoints[i][0];
            srcMeanY += srcPoints[i][1];
            dstMeanX += dstPoints[i][0];
            dstMeanY += dstPoints[i][1];
        }
        srcMeanX /= n;
        srcMeanY /= n;
        dstMeanX /= n;
        dstMeanY /= n;

        double denom = 0.0;
        double numA = 0.0;
        double numB = 0.0;
        for (int i = 0; i < n; i++) {
            double dx = srcPoints[i][0] - srcMeanX;
            double dy = srcPoints[i][1] - srcMeanY;
            double du = dstPoints[i][0] - dstMeanX;
            double dv = dstPoints[i][1] - dstMeanY;
            denom += dx * dx + dy * dy;
            numA += dx * du + dy * dv;
            numB += dx * dv - dy * du;
        }
        if (denom < 1e-12) {
            throw new IllegalArgumentException("Degenerate landmark configuration (zero variance).");
        }
        double a = numA / denom;
        double b = numB / denom;
        double tx = dstMeanX - (a * srcMeanX - b * srcMeanY);
        double ty = dstMeanY - (b * srcMeanX + a * srcMeanY);
        return new SimilarityTransform(a, b, tx, ty);
    }

    /**
     * Aligns and warps a face to 112x112 RGB using the 5 YuNet landmarks and bilinear interpolation.
     */
    public static BufferedImage alignFace112(BufferedImage src, double[][] fiveLandmarks) {
        SimilarityTransform forward = estimateSimilarityTransform(fiveLandmarks, ARCFACE_REF_112);
        double det = forward.a * forward.a + forward.b * forward.b;
        if (det < 1e-12) {
            throw new IllegalArgumentException("Degenerate similarity transform determinant.");
        }

        int srcW = src.getWidth();
        int srcH = src.getHeight();
        int[] srcRgb = src.getRGB(0, 0, srcW, srcH, null, 0, srcW);
        BufferedImage dst = new BufferedImage(ALIGNED_SIZE, ALIGNED_SIZE, BufferedImage.TYPE_INT_RGB);

        for (int v = 0; v < ALIGNED_SIZE; v++) {
            double dv = v - forward.ty;
            for (int u = 0; u < ALIGNED_SIZE; u++) {
                double du = u - forward.tx;
                double sx = (forward.a * du + forward.b * dv) / det;
                double sy = (-forward.b * du + forward.a * dv) / det;
                dst.setRGB(u, v, sampleBilinear(srcRgb, srcW, srcH, sx, sy));
            }
        }
        return dst;
    }

    private static int sampleBilinear(int[] rgb, int w, int h, double x, double y) {
        if (x < 0.0 || y < 0.0 || x > w - 1 || y > h - 1) {
            return 0; // black border padding
        }
        int x0 = (int) Math.floor(x);
        int y0 = (int) Math.floor(y);
        int x1 = Math.min(x0 + 1, w - 1);
        int y1 = Math.min(y0 + 1, h - 1);
        double fx = x - x0;
        double fy = y - y0;

        double w00 = (1.0 - fx) * (1.0 - fy);
        double w10 = fx * (1.0 - fy);
        double w01 = (1.0 - fx) * fy;
        double w11 = fx * fy;

        int c00 = rgb[y0 * w + x0];
        int c10 = rgb[y0 * w + x1];
        int c01 = rgb[y1 * w + x0];
        int c11 = rgb[y1 * w + x1];

        int r = clampByte(w00 * ((c00 >> 16) & 0xFF) + w10 * ((c10 >> 16) & 0xFF)
                + w01 * ((c01 >> 16) & 0xFF) + w11 * ((c11 >> 16) & 0xFF));
        int g = clampByte(w00 * ((c00 >> 8) & 0xFF) + w10 * ((c10 >> 8) & 0xFF)
                + w01 * ((c01 >> 8) & 0xFF) + w11 * ((c11 >> 8) & 0xFF));
        int b = clampByte(w00 * (c00 & 0xFF) + w10 * (c10 & 0xFF)
                + w01 * (c01 & 0xFF) + w11 * (c11 & 0xFF));
        return (r << 16) | (g << 8) | b;
    }

    /**
     * Converts a 112x112 aligned RGB face into SFace NCHW float32 tensor in [0..255] RGB order,
     * matching OpenCV {@code FaceRecognizerSFImpl::feature}:
     * {@code dnn::blobFromImage(_aligned_img, 1.0, Size(112, 112), Scalar(0, 0, 0), true, false)}.
     */
    public static float[] toSFaceTensor(BufferedImage aligned112) {
        if (aligned112.getWidth() != ALIGNED_SIZE || aligned112.getHeight() != ALIGNED_SIZE) {
            throw new IllegalArgumentException("Aligned face must be 112x112.");
        }
        int plane = ALIGNED_SIZE * ALIGNED_SIZE;
        float[] tensor = new float[3 * plane];
        int[] pixels = aligned112.getRGB(0, 0, ALIGNED_SIZE, ALIGNED_SIZE, null, 0, ALIGNED_SIZE);
        for (int i = 0; i < plane; i++) {
            int argb = pixels[i];
            int r = (argb >> 16) & 0xFF;
            int gr = (argb >> 8) & 0xFF;
            int b = argb & 0xFF;
            tensor[i] = r;               // R
            tensor[plane + i] = gr;      // G
            tensor[2 * plane + i] = b;   // B
        }
        return tensor;
    }

    public static float[] l2Normalize(float[] vec) {
        double sumSq = 0.0;
        for (float v : vec) {
            sumSq += (double) v * v;
        }
        double norm = Math.sqrt(sumSq);
        float[] out = new float[vec.length];
        if (norm < 1e-12) {
            return out;
        }
        for (int i = 0; i < vec.length; i++) {
            out[i] = (float) (vec[i] / norm);
        }
        return out;
    }

    public static double cosineSimilarity(float[] emb1, float[] emb2) {
        if (emb1 == null || emb2 == null || emb1.length == 0 || emb1.length != emb2.length) {
            throw new IllegalArgumentException("Embeddings must be non-empty and have the same dimension.");
        }
        float[] n1 = l2Normalize(emb1);
        float[] n2 = l2Normalize(emb2);
        double dot = 0.0;
        for (int i = 0; i < n1.length; i++) {
            dot += (double) n1[i] * n2[i];
        }
        if (!Double.isFinite(dot)) {
            return 0.0;
        }
        return Math.max(-1.0, Math.min(1.0, dot));
    }

    private static int clampByte(double v) {
        return Math.max(0, Math.min(255, (int) Math.round(v)));
    }

    private static int u16be(byte[] data, int pos) {
        return ((data[pos] & 0xFF) << 8) | (data[pos + 1] & 0xFF);
    }

    private static int u16(byte[] data, int pos, boolean littleEndian) {
        if (littleEndian) {
            return (data[pos] & 0xFF) | ((data[pos + 1] & 0xFF) << 8);
        }
        return u16be(data, pos);
    }

    private static long u32(byte[] data, int pos, boolean littleEndian) {
        if (littleEndian) {
            return (data[pos] & 0xFFL)
                    | ((data[pos + 1] & 0xFFL) << 8)
                    | ((data[pos + 2] & 0xFFL) << 16)
                    | ((data[pos + 3] & 0xFFL) << 24);
        }
        return ((data[pos] & 0xFFL) << 24)
                | ((data[pos + 1] & 0xFFL) << 16)
                | ((data[pos + 2] & 0xFFL) << 8)
                | (data[pos + 3] & 0xFFL);
    }
}
