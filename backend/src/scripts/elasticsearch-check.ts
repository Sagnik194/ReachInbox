
import {
  elasticsearchClient,
  checkElasticsearchConnection,
} from "../config/elasticsearch.js";

async function main(): Promise<void> {
  console.log("Testing ReachInbox Elasticsearch connection...\n");

  try {
    const connected = await checkElasticsearchConnection();

    if (!connected) {
      throw new Error("Elasticsearch connection test failed");
    }

    console.log("PASS: Elasticsearch authentication successful.");
    console.log("PASS: Elasticsearch server is reachable.");

    const info = await elasticsearchClient.info();

    console.log("\nElasticsearch server information:");
    console.log("Version:", info.version.number);
    console.log("Cluster:", info.cluster_name);

    console.log("\nALL ELASTICSEARCH CONNECTION CHECKS PASSED.");
  } catch (error: unknown) {
    console.error("\nELASTICSEARCH CONNECTION TEST FAILED.");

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
