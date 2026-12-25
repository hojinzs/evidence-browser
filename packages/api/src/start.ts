// Set production mode before the server or its dependencies read configuration.
process.env.NODE_ENV = "production";
export const server = import("./server");
