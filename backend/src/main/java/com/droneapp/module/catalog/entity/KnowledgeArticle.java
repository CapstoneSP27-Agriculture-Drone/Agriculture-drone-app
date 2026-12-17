package com.droneapp.module.catalog.entity;

import com.droneapp.module.catalog.enums.ArticleStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "knowledge_articles")
public class KnowledgeArticle {
    @Id
    private UUID id;
    @Column(name = "category_id", nullable = false)
    private UUID categoryId;
    @Column(nullable = false, unique = true, length = 200)
    private String slug;
    @Column(nullable = false, length = 250)
    private String title;
    @Column(length = 500)
    private String summary;
    @Column(nullable = false, columnDefinition = "TEXT")
    private String content;
    @Column(name = "cover_image_url", columnDefinition = "TEXT")
    private String coverImageUrl;
    @Column(name = "crop_type_id")
    private UUID cropTypeId;
    @Column(name = "service_id")
    private UUID serviceId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ArticleStatus status = ArticleStatus.DRAFT;
    @Column(name = "published_at")
    private Instant publishedAt;
    @Column(name = "author_id", nullable = false)
    private UUID authorId;
    @Column(name = "view_count", nullable = false)
    private long viewCount;
    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected KnowledgeArticle() { }

    public KnowledgeArticle(UUID categoryId, String slug, String title, String summary, String content,
                            UUID authorId, Instant now) {
        this.id = UUID.randomUUID();
        this.categoryId = categoryId;
        this.slug = slug;
        this.title = title;
        this.summary = summary;
        this.content = content;
        this.authorId = authorId;
        this.status = ArticleStatus.DRAFT;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getCategoryId() { return categoryId; }
    public String getSlug() { return slug; }
    public String getTitle() { return title; }
    public String getSummary() { return summary; }
    public String getContent() { return content; }
    public String getCoverImageUrl() { return coverImageUrl; }
    public UUID getCropTypeId() { return cropTypeId; }
    public UUID getServiceId() { return serviceId; }
    public ArticleStatus getStatus() { return status; }
    public Instant getPublishedAt() { return publishedAt; }
    public UUID getAuthorId() { return authorId; }
    public long getViewCount() { return viewCount; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
}
