// Makes a Mongoose model insert-only: any attempt to update, replace or delete
// documents through the model throws. Used for the item timeline (and, later,
// the stock ledger) so "nobody can rewrite history" is enforced in one place
// rather than relying on every route remembering not to.
//
// This guards the application path. Someone with direct database credentials
// could still modify documents; see docs/schema.md for that trade-off.

const BLOCKED_QUERY_OPS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];

export function appendOnly(schema, { modelLabel = 'This record' } = {}) {
  const fail = () => {
    throw new Error(`${modelLabel} is append-only and cannot be changed or deleted`);
  };

  schema.pre(BLOCKED_QUERY_OPS, function blockQueryWrites() {
    fail();
  });

  // Document-level: allow the first save (insert), block re-saves and deletes.
  schema.pre('save', function blockResave() {
    if (!this.isNew) fail();
  });
  schema.pre('deleteOne', { document: true, query: false }, function blockDocDelete() {
    fail();
  });

  // bulkWrite and insertMany bypass some hooks; only insertMany is safe.
  schema.pre('bulkWrite', function blockBulkWrite() {
    fail();
  });
}
