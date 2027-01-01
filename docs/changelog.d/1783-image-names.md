- **Service images are named `vexaai/vexa-<service>` (#1783).** The ten service images were
  `vexaai/v012-<service>`. Only the new names are published now. Compose and the Helm chart now default to the release tag rather
  than the moving `v012` tag. On upgrade set `IMAGE_TAG` (Compose) or `global.imageTag` (Helm) to
  the release tag, rename any image overrides, and add the new repositories to a registry mirror. See
  [Image names](/upgrade-to-1-0#image-names).
