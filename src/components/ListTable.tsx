import { Table, type TableProps } from 'antd'
import type { ReactNode } from 'react'

export interface ListTableProps<T extends object> extends Omit<TableProps<T>, 'pagination'> {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  totalLabel?: (total: number) => ReactNode
}

/** Shared Ant Design table pagination presentation for server-paged lists. */
export default function ListTable<T extends object>({
  page, pageSize, total, onPageChange, totalLabel, ...tableProps
}: ListTableProps<T>) {
  return <Table<T>
    {...tableProps}
    pagination={{
      current: page,
      pageSize,
      total,
      showSizeChanger: false,
      onChange: onPageChange,
      ...(totalLabel ? { showTotal: totalLabel } : {}),
      styles: { item: { borderRadius: 999 } },
    }}
  />
}
