-- Add chunk index to AI knowledge chunks
ALTER TABLE "AiKnowledgeChunk"
ADD COLUMN "chunkIndex" INTEGER NOT NULL;

-- Add unique constraint for document chunk ordering
CREATE UNIQUE INDEX "AiKnowledgeChunk_documentId_chunkIndex_key"
ON "AiKnowledgeChunk"("documentId", "chunkIndex");