defmodule NotifyWeb.MixProject do
  use Mix.Project

  def project do
    [app: :notify_web, version: "0.1.0", deps: deps()]
  end

  def application do
    [mod: {NotifyWeb.Application, []}]
  end

  defp deps do
    [{:notify_core, in_umbrella: true}, {:plug_cowboy, "~> 2.7"}]
  end
end
