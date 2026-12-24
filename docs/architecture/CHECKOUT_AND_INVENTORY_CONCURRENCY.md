# Transactional Checkout and Inventory Concurrency

## Checkout boundary

Checkout is implemented in `OrderService` as a database transaction. The
service reloads the latest cart after acquiring the per-customer checkout
serialization guard, validates the cart and address, creates the order
snapshot, deducts stock and clears the cart within the transaction.

The transaction uses the SQL Server execution strategy. Failures roll back the
order, stock changes and cart changes together.

## Stock deduction

Stock deduction uses a parameterized conditional SQL update equivalent to:

```sql
UPDATE Products
SET StockQuantity = StockQuantity - @quantity
WHERE Id = @productId
  AND StockQuantity >= @quantity;
```

The affected-row count is checked. If no row is affected, checkout reports
insufficient stock rather than allowing an oversell. Stock restoration during
eligible cancellation uses the corresponding transactional increment.

This SQL condition is the cross-request concurrency control. The application
also uses a per-customer checkout semaphore to prevent duplicate checkouts from
one cart within a single API process. The semaphore is not the stock-safety
mechanism.

## Optimistic concurrency

Cart items and orders use `RowVersion` values. A stale update cannot silently
overwrite a newer update; the service translates the concurrency failure into a
safe API error.

Order status transitions are validated against the lifecycle rules. Customer
cancellation is limited to `Pending` and `Confirmed`, and stock is restored
exactly once inside the cancellation transaction.

## Verification

The backend test suite includes concurrent same-cart checkout, oversell
rejection, multiple customers buying the same product, concurrent status
updates, rollback, cancellation stock restoration and double-restoration
protection. These tests run against real SQL Server rather than an in-memory
provider.
