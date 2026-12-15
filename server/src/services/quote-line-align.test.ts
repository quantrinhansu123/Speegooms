import assert from "node:assert/strict";
import test from "node:test";
import { alignLines } from "./quote-edit-policy";

const line = (stt: string, productName: string, price = 0) => ({ stt, productName, price });

test("inserting a line in the middle does not shift prices onto the wrong product", () => {
  const previous = [line("1", "Bảng hiệu 1", 87), line("2", "Bảng hiệu 2", 174), line("3", "Bảng hiệu 3", 160), line("4", "Cờ size S", 7.6), line("5", "Cờ size M", 32.5)];
  const incoming = [line("1", "Bảng hiệu 1"), line("2", "Bảng hiệu 2"), line("3", "Đá nóng ghim điện"), line("4", "Bảng hiệu 3"), line("5", "Cờ size S"), line("6", "Cờ size M")];
  const aligned = alignLines(previous, incoming);
  assert.deepEqual(aligned.map((item) => item?.price), [87, 174, undefined, 160, 7.6, 32.5]);
});

test("a renamed line still takes the price of the same position when its old name is gone", () => {
  const aligned = alignLines([line("1", "Cờ S", 7.6)], [line("1", "Cờ size S")]);
  assert.equal(aligned[0]?.price, 7.6);
});

test("deleting a line keeps the remaining lines on their own prices", () => {
  const aligned = alignLines([line("1", "A", 1), line("2", "B", 2), line("3", "C", 3)], [line("1", "A"), line("2", "C")]);
  assert.deepEqual(aligned.map((item) => item?.price), [1, 3]);
});
