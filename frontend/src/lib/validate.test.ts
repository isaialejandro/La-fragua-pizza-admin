import { describe, expect, it } from "vitest";

import {
  date,
  dateOrder,
  decimal,
  email,
  integer,
  maxWhole,
  money,
  percent,
  phone,
  range,
  required,
  slug,
  rfc,
  time,
} from "./validate";

describe("required", () => {
  it("rejects blank and whitespace-only text", () => {
    expect(required("")).toBe("required");
    expect(required("   ")).toBe("required");
  });
  it("accepts any visible text", () => {
    expect(required("0")).toBeNull();
  });
});

describe("email", () => {
  it("accepts an ordinary address and skips an empty optional field", () => {
    expect(email("ana@correo.com")).toBeNull();
    expect(email("")).toBeNull();
  });
  it("rejects a missing domain, a space, or a one-letter top level", () => {
    expect(email("ana@correo")).toBe("email");
    expect(email("ana @correo.com")).toBe("email");
    expect(email("ana@correo.c")).toBe("email");
  });
});

describe("phone", () => {
  it("accepts ten digits with spaces or dashes", () => {
    expect(phone("5512345678")).toBeNull();
    expect(phone("55 1234 5678")).toBeNull();
    expect(phone("55-1234-5678")).toBeNull();
  });
  it("rejects nine or eleven digits, and letters", () => {
    expect(phone("551234567")).toBe("phone");
    expect(phone("55123456789")).toBe("phone");
    expect(phone("55abc45678")).toBe("phone");
  });
});

describe("rfc", () => {
  it("accepts a company (12) and a person (13) identifier", () => {
    expect(rfc("ABC850101AB1")).toBeNull();
    expect(rfc("ABCD850101AB1")).toBeNull();
  });
  it("accepts a lower-case entry, since it is normalised", () => {
    expect(rfc("abc850101ab1")).toBeNull();
  });
  it("rejects any other length, and a wrong shape at the right length", () => {
    expect(rfc("ABC850101AB")).toBe("rfc");
    expect(rfc("ABCDE850101AB1")).toBe("rfc");
    expect(rfc("123850101AB1")).toBe("rfc");
  });
});

describe("maxWhole", () => {
  it("limits the digits before the point, ignoring leading zeros", () => {
    expect(maxWhole("12345678.999", 8)).toBeNull();
    expect(maxWhole("0012345678", 8)).toBeNull();
    expect(maxWhole("123456789", 8)).toBe("range");
    expect(maxWhole("", 8)).toBeNull();
  });
});

describe("integer and decimal", () => {
  it("accepts whole numbers, and a negative integer", () => {
    expect(integer("42")).toBeNull();
    expect(integer("-3")).toBeNull();
    expect(integer("4.5")).toBe("integer");
  });
  it("accepts up to two places by default", () => {
    expect(decimal("12.5")).toBeNull();
    expect(decimal("12.345")).toBe("decimal");
    expect(decimal("abc")).toBe("decimal");
  });
});

describe("money", () => {
  it("requires a positive amount", () => {
    expect(money("149")).toBeNull();
    expect(money("0")).toBe("money");
    expect(money("-5")).toBe("money");
  });
  it("rejects more than two decimal places and amounts above the cap", () => {
    expect(money("10.999")).toBe("money");
    expect(money("1000001")).toBe("money");
  });
});

describe("range and percent", () => {
  it("keeps a discount between 0 and 30", () => {
    expect(percent("0")).toBeNull();
    expect(percent("30")).toBeNull();
    expect(percent("31")).toBe("range");
    expect(percent("2.5")).toBe("integer");
  });
  it("applies bounds inclusively", () => {
    expect(range("5", 5, 60)).toBeNull();
    expect(range("4", 5, 60)).toBe("range");
  });
});

describe("time and dateOrder", () => {
  it("accepts a 24-hour clock time and rejects 24:00 and 7:5", () => {
    expect(time("19:30")).toBeNull();
    expect(time("24:00")).toBe("time");
    expect(time("7:5")).toBe("time");
  });
  it("rejects a start later than its end, and allows the same day", () => {
    expect(dateOrder("2026-12-16", "2026-12-22")).toBeNull();
    expect(dateOrder("2026-12-22", "2026-12-22")).toBeNull();
    expect(dateOrder("2026-12-23", "2026-12-22")).toBe("dateOrder");
  });
});

describe("date", () => {
  it("accepts a real calendar date in ISO form", () => {
    expect(date("2026-12-22")).toBeNull();
    expect(date("2028-02-29")).toBeNull(); // leap year
  });
  it("rejects a day that does not exist, and any other shape", () => {
    expect(date("2026-02-30")).toBe("date");
    expect(date("2026-13-01")).toBe("date");
    expect(date("22/12/2026")).toBe("date");
    expect(date("2026-12-22T10:00")).toBe("date");
  });
});

describe("slug", () => {
  it("accepts what Django accepts and refuses spaces and accents", () => {
    expect(slug("lacteos-y_quesos-2")).toBeNull();
    expect(slug("")).toBeNull();
    expect(slug("lácteos")).toBe("slug");
    expect(slug("dos palabras")).toBe("slug");
  });
});
