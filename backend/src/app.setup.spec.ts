import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { configureApp } from "./app.setup";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";

describe("configureApp", () => {
  it("sets /api/v1 global prefix, registers global exception filter, and enables shutdown hooks", () => {
    const setGlobalPrefix = jest.fn();
    const useGlobalFilters = jest.fn();
    const enableShutdownHooks = jest.fn();
    const app = {
      setGlobalPrefix,
      useGlobalFilters,
      enableShutdownHooks,
    } as unknown as INestApplication;

    configureApp(app);

    expect(setGlobalPrefix).toHaveBeenCalledWith("api/v1");
    expect(useGlobalFilters).toHaveBeenCalledWith(
      expect.any(AllExceptionsFilter),
    );
    expect(enableShutdownHooks).toHaveBeenCalledTimes(1);
  });
});
