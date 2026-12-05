defmodule NotifyWeb do
  alias NotifyCore

  def send_receipt(order), do: NotifyCore.render(:receipt, order)
end
