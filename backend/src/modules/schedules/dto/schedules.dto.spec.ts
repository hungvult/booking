import { ValidationPipe } from "@nestjs/common";
import { CreateScheduleDto } from "./create-schedule.dto";
import {
  ManageListSchedulesQueryDto,
  PublicListSchedulesQueryDto,
} from "./list-schedules-query.dto";
import { UpdateScheduleDto } from "./update-schedule.dto";

const SERVICE_ID = "33333333-3333-4333-8333-333333333333";

describe("Schedules DTOs", () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it("validates CreateScheduleDto with optional endTime and capacity", async () => {
    const minimal = await pipe.transform(
      {
        serviceId: SERVICE_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      },
      { type: "body", metatype: CreateScheduleDto },
    );
    expect(minimal).toEqual({
      serviceId: SERVICE_ID,
      startTime: "2027-01-10T09:00:00.000Z",
    });

    await expect(
      pipe.transform(
        { serviceId: SERVICE_ID, startTime: "not-a-date", capacity: 0 },
        { type: "body", metatype: CreateScheduleDto },
      ),
    ).rejects.toThrow();
  });

  it("rejects immutable serviceId and non-positive capacity on UpdateScheduleDto", async () => {
    const valid = await pipe.transform(
      {
        startTime: "2027-01-10T10:00:00.000Z",
        endTime: "2027-01-10T11:00:00.000Z",
        capacity: 15,
      },
      { type: "body", metatype: UpdateScheduleDto },
    );
    expect(valid.capacity).toBe(15);

    await expect(
      pipe.transform(
        { serviceId: SERVICE_ID },
        { type: "body", metatype: UpdateScheduleDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { capacity: 0 },
        { type: "body", metatype: UpdateScheduleDto },
      ),
    ).rejects.toThrow();
  });

  it("validates public and manage schedule query filters", async () => {
    const publicQuery = await pipe.transform(
      {
        serviceId: SERVICE_ID,
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-11T00:00:00.000Z",
      },
      { type: "query", metatype: PublicListSchedulesQueryDto },
    );
    expect(publicQuery).toEqual({
      serviceId: SERVICE_ID,
      from: "2027-01-10T00:00:00.000Z",
      to: "2027-01-11T00:00:00.000Z",
      page: 1,
      limit: 10,
    });

    const manageQuery = await pipe.transform(
      { isActive: "false" },
      { type: "query", metatype: ManageListSchedulesQueryDto },
    );
    expect(manageQuery).toEqual({
      isActive: false,
      page: 1,
      limit: 10,
    });
  });
});
