declare module "s3rver" {
  interface S3rverOptions {
    port?: number;
    address?: string;
    silent?: boolean;
    directory: string;
  }

  interface S3rverInfo {
    address: string;
    family?: string;
    port: number;
  }

  export default class S3rver {
    constructor(options: S3rverOptions);
    run(): Promise<S3rverInfo>;
    close(callback?: (error?: Error | null) => void): void;
  }
}
