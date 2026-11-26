import { jest } from "@jest/globals";
import { PrismaService } from "./prisma.service";

describe("PrismaService", () => {
  let service: PrismaService;

  beforeEach(() => {
    service = new PrismaService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("connects on module init", async () => {
    const connectSpy = jest
      .spyOn(service, "$connect")
      .mockResolvedValue(undefined);

    await service.onModuleInit();

    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("propagates connection errors on module init", async () => {
    jest
      .spyOn(service, "$connect")
      .mockRejectedValue(new Error("connection refused"));

    await expect(service.onModuleInit()).rejects.toThrow("connection refused");
  });

  it("disconnects on module destroy", async () => {
    const disconnectSpy = jest
      .spyOn(service, "$disconnect")
      .mockResolvedValue(undefined);

    await service.onModuleDestroy();

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it("propagates disconnect errors on module destroy", async () => {
    jest
      .spyOn(service, "$disconnect")
      .mockRejectedValue(new Error("disconnect failed"));

    await expect(service.onModuleDestroy()).rejects.toThrow(
      "disconnect failed",
    );
  });

  it("executes SELECT 1 during checkConnection", async () => {
    const queryRawSpy = jest
      .spyOn(service, "$queryRaw")
      .mockResolvedValue([{ "?column?": 1 }]);

    await service.checkConnection();

    expect(queryRawSpy).toHaveBeenCalledTimes(1);
    const [sqlStrings] = queryRawSpy.mock.calls[0] as [TemplateStringsArray];
    expect(sqlStrings[0]).toBe("SELECT 1");
  });

  it("propagates database errors during checkConnection", async () => {
    jest.spyOn(service, "$queryRaw").mockRejectedValue(new Error("db down"));

    await expect(service.checkConnection()).rejects.toThrow("db down");
  });
});
