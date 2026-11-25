
import {
  elasticsearchClient,
} from "../config/elasticsearch.js";

import {
  ensureEmailSearchIndex,
  EMAIL_SEARCH_INDEX,
} from "../services/email-search.service.js";

async function main(): Promise<void> {
  console.log("Creating ReachInbox email search index...\n");

  try {
    await ensureEmailSearchIndex();

    const exists = await elasticsearchClient.indices.exists({
      index: EMAIL_SEARCH_INDEX,
    });

    if (!exists) {
      throw new Error("Email search index was not created");
    }

    const mapping = await elasticsearchClient.indices.getMapping({
      index: EMAIL_SEARCH_INDEX,
    });

    console.log("PASS: Email search index exists.");
    console.log("Index:", EMAIL_SEARCH_INDEX);
    console.log(
      "Mapped fields:",
      Object.keys(
        mapping[EMAIL_SEARCH_INDEX]?.mappings?.properties ?? {},
      ),
    );

    console.log("\nALL INDEX CREATION CHECKS PASSED.");
  } catch (error: unknown) {
    console.error("\nINDEX CREATION TEST FAILED.");

    if (error instanceof Error) {
      console.error("Error:", error.message);
    }

    process.exitCode = 1;
  } finally {
    await elasticsearchClient.close();
  }
}

main().catch((error: unknown) => {
  console.error("Unexpected test error:", error);
  process.exitCode = 1;
});
