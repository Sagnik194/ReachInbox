
import {
  elasticsearchClient,
} from "../config/elasticsearch.js";

import {
  EMAIL_SEARCH_INDEX,
  ensureEmailSearchIndex,
  indexEmailDocument,
  deleteEmailDocument,
  type EmailSearchDocument,
} from "../services/email-search.service.js";

async function main(): Promise<void> {
  const testEmailId = `elasticsearch-test-${Date.now()}`;

  const testDocument: EmailSearchDocument = {
    emailId: testEmailId,
    campaignId: "test-campaign",
    userId: "test-user",
    senderId: "test-sender",
    senderEmail: "sender@example.com",
    recipientEmail: "recipient@example.com",
    subject: "ReachInbox Elasticsearch Integration Test",
    body: "Testing email indexing and full text search functionality.",
    status: "SENT",
    scheduledAt: new Date().toISOString(),
    sentAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  try {
    console.log("Starting Elasticsearch document tests...\n");

    // 1. Ensure the index exists.
    await ensureEmailSearchIndex();

    console.log("PASS: Search index is available.");

    // 2. Insert the test document.
    await indexEmailDocument(testDocument);

    console.log("PASS: Test email indexed.");

    // 3. Refresh the index so the document is immediately searchable.
    await elasticsearchClient.indices.refresh({
      index: EMAIL_SEARCH_INDEX,
    });

    // 4. Retrieve the document by ID.
    const retrieved = await elasticsearchClient.get<EmailSearchDocument>({
      index: EMAIL_SEARCH_INDEX,
      id: testEmailId,
    });

    if (
      !retrieved.found ||
      retrieved._source?.emailId !== testEmailId
    ) {
      throw new Error("Inserted document could not be retrieved");
    }

    console.log("PASS: Indexed document retrieved.");

    // 5. Search by subject.
    const searchResult = await elasticsearchClient.search<EmailSearchDocument>({
      index: EMAIL_SEARCH_INDEX,
      query: {
        bool: {
          filter: [
            { term: { userId: "test-user" } },
          ],
          must: [
            {
              match: {
                subject: "Elasticsearch Integration Test",
              },
            },
          ],
        },
      },
    });

    if (searchResult.hits.total === undefined) {
      throw new Error("Search returned no total count");
    }

    const total =
      typeof searchResult.hits.total === "number"
        ? searchResult.hits.total
        : searchResult.hits.total.value;

    if (total < 1) {
      throw new Error("Test document was not found by search");
    }

    console.log("PASS: Full-text search found the test document.");

    // 6. Delete the test document.
    await deleteEmailDocument(testEmailId);

    await elasticsearchClient.indices.refresh({
      index: EMAIL_SEARCH_INDEX,
    });

    // 7. Verify deletion.
    const afterDelete = await elasticsearchClient.exists({
      index: EMAIL_SEARCH_INDEX,
      id: testEmailId,
    });

    if (afterDelete) {
      throw new Error("Test document still exists after deletion");
    }

    console.log("PASS: Test document deleted.");
    console.log("\nALL ELASTICSEARCH DOCUMENT CHECKS PASSED.");
  } catch (error: unknown) {
    console.error("\nELASTICSEARCH DOCUMENT TEST FAILED.");

    if (error instanceof Error) {
      console.error("Error:", error.message);
    }

    process.exitCode = 1;
  } finally {
    // Best-effort cleanup if a previous step failed.
    try {
      await deleteEmailDocument(testEmailId);
    } catch {
      // Ignore cleanup failures.
    }

    await elasticsearchClient.close();
  }
}

main().catch((error: unknown) => {
  console.error("Unexpected test error:", error);
  process.exitCode = 1;
});
