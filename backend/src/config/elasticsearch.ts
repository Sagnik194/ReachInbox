
import { Client } from "@elastic/elasticsearch";

import { env } from "./env.js";
import { logger } from "../utils/logger.js";

export const elasticsearchClient = new Client({
  node: env.ELASTICSEARCH_NODE,
  auth: {
    apiKey: env.ELASTICSEARCH_API_KEY,
  },
  requestTimeout: 15000,
  maxRetries: 3,
});

export async function checkElasticsearchConnection(): Promise<boolean> {
  try {
    const isAlive = await elasticsearchClient.ping();

    if (!isAlive) {
      logger.error("Elasticsearch ping returned false");
      return false;
    }

    logger.info("Elasticsearch connection established");

    return true;
  } catch (error: unknown) {
    logger.error(
      { err: error },
      "Elasticsearch connection failed",
    );

    return false;
  }
}
