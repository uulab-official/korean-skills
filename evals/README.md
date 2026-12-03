# Evaluation guide

280 scenario specifications (4 per skill): positive trigger, negative trigger, missing input, safety/error. These are not executed model evaluations. Run each scenario with a named agent/version/model/date and record actual evidence, observed output and pass/fail. Use synthetic data only. Separate deterministic helper CI from model behavior evaluation. Release validation checks coverage of all catalog entries, not the model responses.
