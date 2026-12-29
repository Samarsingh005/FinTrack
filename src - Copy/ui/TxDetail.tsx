import { useBooks } from '../hooks/useBooks';
import { useUi } from '../state/ui';
import { Modal } from './Modal';
import { TxCard } from './TxCard';

/** Opens one entry (from a notice or a link) as a larger card in a dialog. */
export function TxDetailHost() {
  const id = useUi((s) => s.detailId);
  const close = useUi((s) => s.closeDetail);
  const books = useBooks();
  const tx = id ? books.txs.find((t) => t.id === id) : undefined;
  const category = tx?.categoryId ? books.categoryById.get(tx.categoryId) : undefined;
  return (
    <Modal open={Boolean(id && tx)} title="Entry details" quietTitle onClose={close}>
      {tx && <TxCard key={tx.id} tx={tx} category={category} large startFlipped={false} onDone={close} />}
    </Modal>
  );
}
